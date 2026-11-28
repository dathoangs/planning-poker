import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { BackendProvider, useBackend } from "@/lib/backend/BackendProvider";
import { BackendError, type RoomSnapshot } from "@/lib/backend/types";
import { getErrorMessage } from "@/lib/errors";
import { useRoom } from "@/hooks/useRoom";
import { createFakeBackend, type FakeBackend } from "@/test/fakeBackend";

type JoinedSnapshot = Extract<RoomSnapshot, { joined: true }>;

function wrapperFor(backend: FakeBackend) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <BackendProvider backend={backend}>{children}</BackendProvider>;
  };
}

async function renderRoom(backend: FakeBackend = createFakeBackend()) {
  const view = renderHook(() => useRoom("ABC234"), {
    wrapper: wrapperFor(backend),
  });
  await waitFor(() => expect(view.result.current.status).toBe("ready"));
  return { backend, ...view };
}

function joinedSnapshot(snapshot: RoomSnapshot | null): JoinedSnapshot {
  if (!snapshot || !snapshot.joined) {
    throw new Error("Expected a joined room snapshot");
  }
  return snapshot;
}

describe("useRoom", () => {
  it("loads the room and its participants", async () => {
    const backend = createFakeBackend();
    const { result } = renderHook(() => useRoom("ABC234"), {
      wrapper: wrapperFor(backend),
    });

    expect(result.current.status).toBe("loading");

    await waitFor(() => expect(result.current.status).toBe("ready"));

    const snapshot = joinedSnapshot(result.current.snapshot);
    expect(snapshot.room).toMatchObject({
      code: "ABC234",
      name: "Sprint 42 planning",
    });
    expect(snapshot.participants.map((participant) => participant.name)).toEqual(
      ["Alex", "Sam"],
    );
    expect(snapshot.me).toMatchObject({
      id: "u1",
      name: "Alex",
      isHost: true,
      vote: null,
    });
  });

  it("casts a vote without exposing hidden values", async () => {
    const { backend, result } = await renderRoom();

    await act(async () => {
      await result.current.vote("5");
    });

    let snapshot = joinedSnapshot(result.current.snapshot);
    expect(snapshot.me.vote).toBe("5");
    expect(snapshot.votes).toBeNull();
    expect(snapshot.participants.find((p) => p.id === "u1")?.hasVoted).toBe(
      true,
    );
    expect(snapshot.participants.find((p) => p.id === "u2")?.hasVoted).toBe(
      false,
    );

    backend.setMeId("u2");
    await backend.castVote("ABC234", "8");
    backend.setMeId("u1");
    backend.emit();

    await waitFor(() => {
      const current = joinedSnapshot(result.current.snapshot);
      expect(current.participants.find((p) => p.id === "u2")?.hasVoted).toBe(
        true,
      );
    });

    snapshot = joinedSnapshot(result.current.snapshot);
    expect(snapshot.votes).toBeNull();
  });

  it("reveals votes and starts a new round", async () => {
    const { backend, result } = await renderRoom();

    await act(async () => {
      await result.current.vote("5");
    });
    backend.setMeId("u2");
    await backend.castVote("ABC234", "8");
    backend.setMeId("u1");

    await act(async () => {
      await result.current.reveal();
    });

    let snapshot = joinedSnapshot(result.current.snapshot);
    expect(snapshot.room.revealed).toBe(true);
    expect(snapshot.votes).toEqual({ u1: "5", u2: "8" });

    await act(async () => {
      await result.current.newRound();
    });

    snapshot = joinedSnapshot(result.current.snapshot);
    expect(snapshot.room.revealed).toBe(false);
    expect(snapshot.votes).toBeNull();
    expect(snapshot.me.vote).toBeNull();
    expect(snapshot.participants.every((p) => !p.hasVoted)).toBe(true);
  });

  it("reports INVALID_CODE for a malformed room code", () => {
    const { result } = renderHook(() => useRoom("NOT-A-CODE"), {
      wrapper: wrapperFor(createFakeBackend()),
    });

    expect(result.current.status).toBe("error");
    expect(result.current.error?.code).toBe("INVALID_CODE");
    expect(result.current.snapshot).toBeNull();
  });

  it("reports a backend error when the room does not exist", async () => {
    const { result } = renderHook(() => useRoom("ZZZZZZ"), {
      wrapper: wrapperFor(createFakeBackend()),
    });

    await waitFor(() => expect(result.current.status).toBe("error"));

    expect(result.current.error?.code).toBe("ROOM_NOT_FOUND");
    expect(result.current.snapshot).toBeNull();
  });
});

describe("getErrorMessage", () => {
  it("maps backend error codes to English messages", () => {
    expect(getErrorMessage(new BackendError("NAME_TAKEN"))).toBe(
      "That name is already taken in this room.",
    );
    expect(getErrorMessage(new BackendError("ROOM_REVEALED"))).toBe(
      "Votes are already revealed. Start a new round to vote again.",
    );
  });

  it("falls back to the unknown message for other errors", () => {
    expect(getErrorMessage(new Error("boom"))).toBe(
      "Something went wrong. Please try again.",
    );
    expect(getErrorMessage("nope")).toBe(
      "Something went wrong. Please try again.",
    );
  });
});

describe("useBackend", () => {
  it("throws when used outside a BackendProvider", () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    expect(() => renderHook(() => useBackend())).toThrow(
      "useBackend must be used within a BackendProvider",
    );

    consoleError.mockRestore();
  });
});
