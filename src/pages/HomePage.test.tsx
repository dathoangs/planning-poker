import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Backend } from "@/lib/backend/types";
import { DEFAULT_DECK, DECK_RULES_MESSAGE } from "@/lib/deck";
import { getSavedName, saveName } from "@/lib/session";
import { HomePage } from "@/pages/HomePage";
import { createFakeBackend, type FakeBackend } from "@/test/fakeBackend";
import { renderWithBackend } from "@/test/render";

function renderHome(backend: Backend = createFakeBackend()) {
  return renderWithBackend(<HomePage />, { backend });
}

function createBackendWithFixedCode(): FakeBackend {
  const backend = createFakeBackend();
  backend.createRoom = async () => ({ code: "ABC234" });
  return backend;
}

describe("HomePage", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("creates a room and navigates to it", async () => {
    const user = userEvent.setup();
    renderHome(createBackendWithFixedCode());

    await user.type(screen.getByLabelText("Your name"), "Alex");
    await user.type(screen.getByLabelText("Room name (optional)"), "Sprint 42");
    await user.click(screen.getByRole("button", { name: "Create room" }));

    expect(await screen.findByText("Room route ABC234")).toBeInTheDocument();
    expect(getSavedName()).toBe("Alex");
  });

  it("uses the Fibonacci deck by default", async () => {
    const user = userEvent.setup();
    const backend = createFakeBackend();
    const createRoom = vi.spyOn(backend, "createRoom");
    renderHome(backend);

    expect(screen.getByLabelText("Card deck")).toHaveValue("fibonacci");

    await user.type(screen.getByLabelText("Your name"), "Alex");
    await user.click(screen.getByRole("button", { name: "Create room" }));

    await screen.findByText(/Room route/);
    expect(createRoom).toHaveBeenCalledWith(
      expect.objectContaining({ deck: [...DEFAULT_DECK] }),
    );
  });

  it("creates a room with a preset deck", async () => {
    const user = userEvent.setup();
    const backend = createFakeBackend();
    const createRoom = vi.spyOn(backend, "createRoom");
    renderHome(backend);

    await user.type(screen.getByLabelText("Your name"), "Alex");
    await user.selectOptions(screen.getByLabelText("Card deck"), "tshirt");
    await user.click(screen.getByRole("button", { name: "Create room" }));

    await screen.findByText(/Room route/);
    expect(createRoom).toHaveBeenCalledWith(
      expect.objectContaining({ deck: ["XS", "S", "M", "L", "XL", "?"] }),
    );
  });

  it("parses a custom comma-separated deck", async () => {
    const user = userEvent.setup();
    const backend = createFakeBackend();
    const createRoom = vi.spyOn(backend, "createRoom");
    renderHome(backend);

    await user.type(screen.getByLabelText("Your name"), "Alex");
    await user.selectOptions(screen.getByLabelText("Card deck"), "custom");
    await user.type(
      screen.getByLabelText("Custom cards"),
      "1, 2, 3, 5, 8,",
    );
    await user.click(screen.getByRole("button", { name: "Create room" }));

    await screen.findByText(/Room route/);
    expect(createRoom).toHaveBeenCalledWith(
      expect.objectContaining({ deck: ["1", "2", "3", "5", "8"] }),
    );
  });

  it("rejects an invalid custom deck before creating the room", async () => {
    const user = userEvent.setup();
    const backend = createFakeBackend();
    const createRoom = vi.spyOn(backend, "createRoom");
    renderHome(backend);

    await user.type(screen.getByLabelText("Your name"), "Alex");
    await user.selectOptions(screen.getByLabelText("Card deck"), "custom");
    await user.type(screen.getByLabelText("Custom cards"), "5");
    await user.click(screen.getByRole("button", { name: "Create room" }));

    expect(await screen.findAllByText(DECK_RULES_MESSAGE)).toHaveLength(2);
    expect(createRoom).not.toHaveBeenCalled();
    expect(screen.queryByText(/Room route/)).not.toBeInTheDocument();
  });

  it("joins a room with a normalized code", async () => {
    const user = userEvent.setup();
    renderHome();

    await user.type(screen.getByLabelText("Your name"), "Kim");
    const codeInput = screen.getByLabelText("Room code");
    await user.type(codeInput, "abc234");
    expect(codeInput).toHaveValue("ABC234");

    await user.click(screen.getByRole("button", { name: "Join room" }));

    expect(await screen.findByText("Room route ABC234")).toBeInTheDocument();
    expect(getSavedName()).toBe("Kim");
  });

  it("prefills the name saved in this browser", () => {
    saveName("Alex");
    renderHome();

    expect(screen.getByLabelText("Your name")).toHaveValue("Alex");
  });

  it("shows an error on the name field and stays on the page when the name is missing", async () => {
    const user = userEvent.setup();
    renderHome(createBackendWithFixedCode());

    await user.click(screen.getByRole("button", { name: "Create room" }));

    const nameInput = screen.getByLabelText("Your name");
    expect(nameInput).toHaveAttribute("aria-invalid", "true");
    expect(nameInput).toHaveFocus();
    expect(nameInput).toHaveAccessibleDescription(
      "Enter a name between 1 and 40 characters.",
    );
    expect(screen.queryByText(/Room route/)).not.toBeInTheDocument();
  });

  it("validates the room code length", async () => {
    const user = userEvent.setup();
    renderHome();

    await user.type(screen.getByLabelText("Your name"), "Alex");
    await user.type(screen.getByLabelText("Room code"), "ABC");
    await user.click(screen.getByRole("button", { name: "Join room" }));

    expect(
      screen.getByText("Room codes are 6 characters."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Room route/)).not.toBeInTheDocument();
  });

  it("shows backend errors such as a duplicate name", async () => {
    const user = userEvent.setup();
    renderHome();

    await user.type(screen.getByLabelText("Your name"), "sam");
    await user.type(screen.getByLabelText("Room code"), "ABC234");
    await user.click(screen.getByRole("button", { name: "Join room" }));

    expect(
      await screen.findByText("That name is already taken in this room."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Room route/)).not.toBeInTheDocument();
  });

  it("disables both actions while a request is in flight", async () => {
    const user = userEvent.setup();
    const backend = createFakeBackend();
    let resolveCreate: (value: { code: string }) => void = () => {};
    backend.createRoom = () =>
      new Promise((resolve) => {
        resolveCreate = resolve;
      });
    renderHome(backend);

    await user.type(screen.getByLabelText("Your name"), "Alex");
    await user.click(screen.getByRole("button", { name: "Create room" }));

    expect(screen.getByRole("button", { name: "Creating…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Join room" })).toBeDisabled();

    await act(async () => {
      resolveCreate({ code: "ABC234" });
    });

    expect(await screen.findByText("Room route ABC234")).toBeInTheDocument();
  });
});
