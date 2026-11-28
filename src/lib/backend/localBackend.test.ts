import { describe, expect, it, vi } from "vitest";
import {
  LocalBackend,
  type LocalRoomRecord,
} from "@/lib/backend/localBackend";
import type { RoomSnapshot } from "@/lib/backend/types";
import { DEFAULT_DECK } from "@/lib/deck";

const START = Date.parse("2026-11-29T10:00:00.000Z");
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

class MemoryStorage implements Storage {
  private readonly data = new Map<string, string>();

  get length(): number {
    return this.data.size;
  }

  clear(): void {
    this.data.clear();
  }

  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.data.delete(key);
  }

  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

function createHarness() {
  const storage = new MemoryStorage();
  let current = START;

  return {
    storage,
    advance(ms: number): void {
      current += ms;
    },
    backendFor(userId: string): LocalBackend {
      return new LocalBackend({ storage, userId, now: () => new Date(current) });
    },
  };
}

function joinedSnapshot(
  snapshot: RoomSnapshot,
): Extract<RoomSnapshot, { joined: true }> {
  if (!snapshot.joined) throw new Error("Expected a joined room snapshot");
  return snapshot;
}

function readRecord(storage: Storage, code: string): LocalRoomRecord {
  const raw = storage.getItem(`pp:room:${code}`);
  if (!raw) throw new Error("Expected a room record in storage");
  return JSON.parse(raw) as LocalRoomRecord;
}

async function createJoinedRoom() {
  const harness = createHarness();
  const host = harness.backendFor("user-a");
  const guest = harness.backendFor("user-b");
  const { code } = await host.createRoom({
    hostName: "Alex",
    roomName: "Sprint 42",
  });
  await guest.joinRoom(code, "Sam");
  return { ...harness, host, guest, code };
}

/** Lets queued BroadcastChannel messages drain before asserting. */
function flushRealtime(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 10));
}

describe("LocalBackend core", () => {
  it("creates a room, previews it for another tab, and lets that tab join", async () => {
    const { storage, backendFor } = createHarness();
    const host = backendFor("user-a");
    const guest = backendFor("user-b");

    const { code } = await host.createRoom({
      hostName: "Alex",
      roomName: "Sprint 42",
    });
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);

    const preview = await guest.getRoom(code);
    expect(preview).toMatchObject({
      joined: false,
      room: { code, name: "Sprint 42" },
    });

    await guest.joinRoom(code, "Sam");
    const snapshot = joinedSnapshot(await guest.getRoom(code));

    expect(snapshot.room).toMatchObject({
      code,
      name: "Sprint 42",
      revealed: false,
    });
    expect(snapshot.me).toEqual({
      id: "user-b",
      name: "Sam",
      isHost: false,
      vote: null,
    });
    expect(snapshot.participants.map((participant) => participant.id)).toEqual([
      "user-a",
      "user-b",
    ]);
    expect(snapshot.participants.every((participant) => participant.online)).toBe(
      true,
    );
    expect(snapshot.votes).toBeNull();
    expect(readRecord(storage, code).participants["user-b"].name).toBe("Sam");
  });

  it("rejects invalid codes and missing rooms", async () => {
    const { backendFor } = createHarness();
    const backend = backendFor("user-a");

    await expect(backend.getRoom("ABC")).rejects.toMatchObject({
      code: "INVALID_CODE",
    });
    await expect(backend.joinRoom("ABC", "Alex")).rejects.toMatchObject({
      code: "INVALID_CODE",
    });
    await expect(backend.getRoom("ABC234")).rejects.toMatchObject({
      code: "ROOM_NOT_FOUND",
    });
    await expect(backend.joinRoom("ABC234", "Alex")).rejects.toMatchObject({
      code: "ROOM_NOT_FOUND",
    });
  });

  it("rejects a duplicate name regardless of casing", async () => {
    const { backendFor } = createHarness();
    const host = backendFor("user-a");
    const guest = backendFor("user-b");
    const { code } = await host.createRoom({ hostName: "Alex" });

    await expect(guest.joinRoom(code, " aLeX ")).rejects.toMatchObject({
      code: "NAME_TAKEN",
    });

    await guest.joinRoom(code, "Sam");
    const snapshot = joinedSnapshot(await host.getRoom(code));
    expect(snapshot.participants.map((participant) => participant.name)).toEqual([
      "Alex",
      "Sam",
    ]);
  });

  it("updates the name when the same user rejoins instead of adding a participant", async () => {
    const { advance, backendFor } = createHarness();
    const host = backendFor("user-a");
    const { code } = await host.createRoom({ hostName: "Alex" });

    advance(5_000);
    await host.joinRoom(code, "Alexandra");

    const snapshot = joinedSnapshot(await host.getRoom(code));
    expect(snapshot.participants).toHaveLength(1);
    expect(snapshot.me.name).toBe("Alexandra");
    expect(snapshot.participants[0]).toMatchObject({
      name: "Alexandra",
      isHost: true,
      joinedAt: new Date(START).toISOString(),
    });
  });

  it("hands the host role to the earliest participant when the host leaves", async () => {
    const { advance, backendFor } = createHarness();
    const host = backendFor("user-a");
    const early = backendFor("user-b");
    const late = backendFor("user-c");

    const { code } = await host.createRoom({ hostName: "Alex" });
    advance(1_000);
    await early.joinRoom(code, "Sam");
    advance(1_000);
    await late.joinRoom(code, "Kim");

    await host.leaveRoom(code);

    const snapshot = joinedSnapshot(await early.getRoom(code));
    expect(snapshot.room.hostId).toBe("user-b");
    expect(snapshot.me.isHost).toBe(true);
    expect(snapshot.participants.map((participant) => participant.id)).toEqual([
      "user-b",
      "user-c",
    ]);
    expect(await host.getRoom(code)).toMatchObject({ joined: false });
  });

  it("allows 10 rooms per hour and rate-limits the next attempt", async () => {
    const { advance, backendFor } = createHarness();
    const backend = backendFor("user-a");

    for (let index = 0; index < 10; index += 1) {
      await backend.createRoom({ hostName: "Alex" });
    }

    await expect(
      backend.createRoom({ hostName: "Alex" }),
    ).rejects.toMatchObject({ code: "RATE_LIMITED" });

    advance(HOUR_MS + 1);
    await expect(backend.createRoom({ hostName: "Alex" })).resolves.toHaveProperty(
      "code",
    );
  });

  it("deletes rooms inactive for more than 30 days", async () => {
    const { advance, backendFor, storage } = createHarness();
    const backend = backendFor("user-a");

    const { code: oldCode } = await backend.createRoom({ hostName: "Alex" });
    advance(30 * DAY_MS + 1_000);
    const { code: newCode } = await backend.createRoom({ hostName: "Alex" });

    expect(storage.getItem(`pp:room:${oldCode}`)).toBeNull();
    expect(storage.getItem(`pp:room:${newCode}`)).not.toBeNull();
  });

  it("keeps lastSeenAt unchanged when reading a room", async () => {
    const { advance, backendFor, storage } = createHarness();
    const backend = backendFor("user-a");
    const { code } = await backend.createRoom({ hostName: "Alex" });

    const before = readRecord(storage, code);
    advance(10_000);
    await backend.getRoom(code);
    const after = readRecord(storage, code);

    expect(after.participants["user-a"].lastSeenAt).toBe(
      before.participants["user-a"].lastSeenAt,
    );
  });
});

describe("LocalBackend voting", () => {
  it("hides votes until the host reveals them", async () => {
    const { host, guest, code } = await createJoinedRoom();

    await guest.castVote(code, "5");

    const hostView = joinedSnapshot(await host.getRoom(code));
    expect(hostView.votes).toBeNull();
    expect(
      hostView.participants.find((participant) => participant.id === "user-b"),
    ).toMatchObject({ hasVoted: true });

    const guestView = joinedSnapshot(await guest.getRoom(code));
    expect(guestView.votes).toBeNull();
    expect(guestView.me.vote).toBe("5");

    await host.revealVotes(code);

    const revealed = joinedSnapshot(await guest.getRoom(code));
    expect(revealed.room.revealed).toBe(true);
    expect(revealed.votes).toEqual({ "user-b": "5" });
  });

  it("rejects values outside the deck and non-members", async () => {
    const { backendFor, host, code } = await createJoinedRoom();
    const stranger = backendFor("user-c");

    await expect(host.castVote(code, "4")).rejects.toMatchObject({
      code: "INVALID_VOTE",
    });
    await expect(stranger.castVote(code, "5")).rejects.toMatchObject({
      code: "NOT_JOINED",
    });
  });

  it("keeps host-only actions host-only and blocks voting after reveal", async () => {
    const { host, guest, code } = await createJoinedRoom();

    await expect(guest.revealVotes(code)).rejects.toMatchObject({
      code: "NOT_HOST",
    });
    await expect(guest.newRound(code)).rejects.toMatchObject({
      code: "NOT_HOST",
    });

    await guest.castVote(code, "8");
    await host.revealVotes(code);

    await expect(guest.castVote(code, "5")).rejects.toMatchObject({
      code: "ROOM_REVEALED",
    });
    await expect(guest.clearVote(code)).rejects.toMatchObject({
      code: "ROOM_REVEALED",
    });
  });

  it("clears a vote and starts a new round", async () => {
    const { host, guest, code } = await createJoinedRoom();

    await guest.castVote(code, "5");
    await guest.clearVote(code);
    expect(joinedSnapshot(await guest.getRoom(code)).me.vote).toBeNull();

    await guest.castVote(code, "13");
    await host.revealVotes(code);
    await host.newRound(code);

    const snapshot = joinedSnapshot(await guest.getRoom(code));
    expect(snapshot.room.revealed).toBe(false);
    expect(snapshot.votes).toBeNull();
    expect(snapshot.me.vote).toBeNull();
    expect(snapshot.participants.every((participant) => !participant.hasVoted)).toBe(
      true,
    );
  });

  it("allows takeover only after the host has been away for 2 minutes", async () => {
    const { advance, host, guest, code } = await createJoinedRoom();

    await expect(guest.takeHost(code)).rejects.toMatchObject({
      code: "HOST_ACTIVE",
    });
    await expect(host.takeHost(code)).resolves.toBeUndefined();

    advance(2 * 60 * 1000 + 1);
    expect(joinedSnapshot(await guest.getRoom(code)).room.canTakeHost).toBe(true);

    await guest.takeHost(code);

    const snapshot = joinedSnapshot(await guest.getRoom(code));
    expect(snapshot.room.hostId).toBe("user-b");
    expect(snapshot.me.isHost).toBe(true);
    expect(snapshot.room.canTakeHost).toBe(false);
  });

  it("marks participants offline after 90 seconds and online again on heartbeat", async () => {
    const { advance, host, guest, code } = await createJoinedRoom();

    advance(91_000);
    let snapshot = joinedSnapshot(await host.getRoom(code));
    expect(
      snapshot.participants.find((participant) => participant.id === "user-a"),
    ).toMatchObject({ online: false });
    expect(
      snapshot.participants.find((participant) => participant.id === "user-b"),
    ).toMatchObject({ online: false });

    await guest.heartbeat(code);

    snapshot = joinedSnapshot(await host.getRoom(code));
    expect(
      snapshot.participants.find((participant) => participant.id === "user-a"),
    ).toMatchObject({ online: false });
    expect(
      snapshot.participants.find((participant) => participant.id === "user-b"),
    ).toMatchObject({ online: true });
  });
});

describe("LocalBackend custom decks", () => {
  it("defaults new rooms to the Fibonacci deck", async () => {
    const { host, code } = await createJoinedRoom();

    expect(joinedSnapshot(await host.getRoom(code)).room.deck).toEqual([
      ...DEFAULT_DECK,
    ]);
  });

  it("stores a custom deck and validates votes against it", async () => {
    const { backendFor } = createHarness();
    const host = backendFor("user-a");
    const deck = ["XS", "S", "M", "L", "XL", "?"];

    const { code } = await host.createRoom({ hostName: "Alex", deck });
    expect(joinedSnapshot(await host.getRoom(code)).room.deck).toEqual(deck);

    await expect(host.castVote(code, "5")).rejects.toMatchObject({
      code: "INVALID_VOTE",
    });

    await host.castVote(code, "M");
    expect(joinedSnapshot(await host.getRoom(code)).me.vote).toBe("M");
  });

  it("rejects an invalid deck at creation", async () => {
    const { backendFor } = createHarness();
    const host = backendFor("user-a");

    await expect(
      host.createRoom({ hostName: "Alex", deck: ["5"] }),
    ).rejects.toMatchObject({ code: "INVALID_DECK" });
    await expect(
      host.createRoom({ hostName: "Alex", deck: ["S", "s"] }),
    ).rejects.toMatchObject({ code: "INVALID_DECK" });
  });

  it("backfills the default deck for rooms stored before custom decks", async () => {
    const { backendFor, storage } = createHarness();
    const host = backendFor("user-a");
    const { code } = await host.createRoom({ hostName: "Alex" });

    const legacy = { ...readRecord(storage, code) } as Partial<LocalRoomRecord>;
    delete legacy.deck;
    storage.setItem(`pp:room:${code}`, JSON.stringify(legacy));

    expect(joinedSnapshot(await host.getRoom(code)).room.deck).toEqual([
      ...DEFAULT_DECK,
    ]);
  });
});

describe("LocalBackend subscriptions", () => {
  it("notifies other instances and ignores its own changes", async () => {
    const { host, guest, code } = await createJoinedRoom();
    const onChange = vi.fn();
    const onStatus = vi.fn();
    const unsubscribe = host.subscribe(code, { onChange, onStatus });

    expect(onStatus).toHaveBeenCalledWith("live");

    await host.castVote(code, "8");
    await flushRealtime();
    expect(onChange).not.toHaveBeenCalled();

    await guest.castVote(code, "5");
    expect(onChange).toHaveBeenCalled();

    unsubscribe();
  });

  it("does not notify when a room is read", async () => {
    const { host, guest, code } = await createJoinedRoom();
    const onChange = vi.fn();
    const unsubscribe = host.subscribe(code, { onChange });

    await guest.castVote(code, "5");
    await flushRealtime();
    onChange.mockClear();

    await host.getRoom(code);
    await flushRealtime();
    expect(onChange).not.toHaveBeenCalled();

    unsubscribe();
  });

  it("stops notifying after unsubscribe", async () => {
    const { host, guest, code } = await createJoinedRoom();
    const onChange = vi.fn();
    const unsubscribe = host.subscribe(code, { onChange });

    unsubscribe();
    await guest.castVote(code, "5");
    await flushRealtime();

    expect(onChange).not.toHaveBeenCalled();
  });
});
