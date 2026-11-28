import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BackendError,
  type Backend,
  type RealtimeStatus,
  type RoomSnapshot,
} from "@/lib/backend/types";
import { RoomPage } from "@/pages/RoomPage";
import { createFakeBackend, type FakeBackend } from "@/test/fakeBackend";
import { renderWithBackend } from "@/test/render";

function renderRoom(backend: Backend = createFakeBackend()) {
  return renderWithBackend(<RoomPage />, {
    backend,
    route: "/room/ABC234",
    path: "/room/:code",
  });
}

const clipboardDescriptor = Object.getOwnPropertyDescriptor(
  navigator,
  "clipboard",
);

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  // Restore whatever this environment had before a test mocked the clipboard.
  if (clipboardDescriptor) {
    Object.defineProperty(navigator, "clipboard", clipboardDescriptor);
  } else {
    Reflect.deleteProperty(navigator, "clipboard");
  }
});

function tableRegion(): HTMLElement {
  return screen.getByRole("region", { name: "Table" });
}

function tableElement(): HTMLElement {
  const table = tableRegion().querySelector<HTMLElement>('[data-slot="table"]');
  if (!table) throw new Error("Table element not found");
  return table;
}

function seatElements(): HTMLElement[] {
  return within(tableRegion()).getAllByRole("listitem");
}

function seatNamed(name: string): HTMLElement {
  const seat = seatElements().find(
    (element) =>
      element.querySelector("[title]")?.getAttribute("title") === name,
  );
  if (!seat) throw new Error(`Seat not found: ${name}`);
  return seat;
}

function seatCard(name: string): Element {
  const card = seatNamed(name).querySelector('[data-slot="seat-card"]');
  if (!card) throw new Error(`Seat card not found: ${name}`);
  return card;
}

function seatNames(): Array<string | null> {
  return seatElements().map(
    (seat) => seat.querySelector("[title]")?.getAttribute("title") ?? null,
  );
}

describe("RoomPage", () => {
  it("renders the room identity, seats, and a single invite action", async () => {
    renderRoom();

    expect(
      await screen.findByRole("heading", { name: "Sprint 42 planning" }),
    ).toBeInTheDocument();
    expect(screen.getByText("ABC234")).toBeInTheDocument();
    expect(await screen.findByText("Live")).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: "Copy invite link" }),
    ).toHaveLength(1);
    expect(
      screen.queryByRole("button", { name: "Copy room code" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("complementary", { name: "Participants" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: /Participants/ }),
    ).not.toBeInTheDocument();

    const table = tableRegion();
    expect(seatNames()).toEqual(["Alex", "Sam"]);
    expect(within(table).getByText("You")).toBeInTheDocument();
    expect(within(table).getByText("Host")).toBeInTheDocument();
    expect(within(table).getAllByText("Online")).toHaveLength(2);
  });

  it("hints to share the invite link when the user is alone", async () => {
    const backend = createFakeBackend();
    backend.setMeId("u2");
    await backend.leaveRoom("ABC234");
    backend.setMeId("u1");
    renderRoom(backend);

    await screen.findByRole("heading", { name: "Sprint 42 planning" });
    expect(
      screen.getByText("You're the only one here. Share the invite link."),
    ).toBeInTheDocument();
  });

  it("shows the loading skeleton before the snapshot resolves", () => {
    const backend = createFakeBackend();
    backend.getRoom = () => new Promise<RoomSnapshot>(() => {});
    renderRoom(backend);

    expect(screen.getByText("Loading room…")).toBeInTheDocument();
  });

  it("shows the not-found state when the room is missing", async () => {
    const backend = createFakeBackend();
    backend.getRoom = async () => {
      throw new BackendError("ROOM_NOT_FOUND");
    };
    renderRoom(backend);

    expect(await screen.findByText("Room not found")).toBeInTheDocument();
    expect(
      screen.getByText("Check the code or ask for a new invite link."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to home" })).toHaveAttribute(
      "href",
      "/",
    );
  });

  it("copies the invite link", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    renderRoom();

    await screen.findByRole("heading", { name: "Sprint 42 planning" });
    await user.click(screen.getByRole("button", { name: "Copy invite link" }));

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText.mock.calls[0]?.[0]).toContain("#/room/ABC234");
  });

  it("renders the voting deck in the room shell outside main", async () => {
    renderRoom();

    await screen.findByRole("heading", { name: "Sprint 42 planning" });

    const main = screen.getByRole("main");
    expect(
      within(main).queryByRole("region", { name: "Voting" }),
    ).not.toBeInTheDocument();

    const voting = screen.getByRole("region", { name: "Voting" });
    expect(
      within(voting).getAllByRole("button", { name: /^Vote / }),
    ).toHaveLength(10);
    expect(
      within(voting).queryByText("1–9 · 0 to vote"),
    ).not.toBeInTheDocument();
    expect(
      within(voting).queryByRole("button", { name: "Clear vote" }),
    ).not.toBeInTheDocument();
    expect(
      within(voting).queryByRole("button", { name: "Reveal votes" }),
    ).not.toBeInTheDocument();
  });

  it("keeps the stage width stable when the scrollbar toggles", async () => {
    renderRoom();

    await screen.findByRole("heading", { name: "Sprint 42 planning" });

    // A toggling scrollbar changes the measured stage width, which rescales
    // the ring and toggles the scrollbar again every frame.
    expect(screen.getByRole("main")).toHaveClass(
      "[scrollbar-gutter:stable]",
    );
  });

  it("lets the table actions receive clicks through the seat ring", async () => {
    renderRoom();

    await screen.findByRole("heading", { name: "Sprint 42 planning" });

    // The ring spans the whole stage, so the container must be transparent to
    // pointer events or it covers the table's Reveal button.
    const seatList = within(tableRegion()).getByRole("list", { name: "Seats" });
    expect(seatList).toHaveClass("pointer-events-none");

    const seats = seatElements();
    expect(seats.length).toBeGreaterThan(0);
    for (const seat of seats) {
      expect(seat).toHaveClass("pointer-events-auto");
    }
  });

  it("casts, toggles, and clears a vote from the deck and seats", async () => {
    const user = userEvent.setup();
    renderRoom();

    await screen.findByRole("heading", { name: "Sprint 42 planning" });

    const voting = screen.getByRole("region", { name: "Voting" });
    const five = within(voting).getByRole("button", { name: "Vote 5" });
    await user.click(five);

    expect(five).toHaveAttribute("aria-pressed", "true");
    await waitFor(() =>
      expect(seatCard("Alex")).toHaveAttribute("data-state", "voted"),
    );
    expect(
      within(voting).getByRole("button", { name: "Clear vote" }),
    ).toBeInTheDocument();
    expect(
      within(tableRegion()).getByRole("button", { name: "Reveal votes" }),
    ).toBeInTheDocument();

    await user.click(five);

    expect(five).toHaveAttribute("aria-pressed", "false");
    await waitFor(() =>
      expect(seatCard("Alex")).toHaveAttribute("data-state", "waiting"),
    );
    expect(
      within(voting).queryByRole("button", { name: "Clear vote" }),
    ).not.toBeInTheDocument();
    await waitFor(() =>
      expect(
        within(tableRegion()).queryByRole("button", { name: "Reveal votes" }),
      ).not.toBeInTheDocument(),
    );
  });

  it("clears the vote with the Clear vote button", async () => {
    const user = userEvent.setup();
    renderRoom();

    await screen.findByRole("heading", { name: "Sprint 42 planning" });

    const voting = screen.getByRole("region", { name: "Voting" });
    await user.click(within(voting).getByRole("button", { name: "Vote 5" }));
    await waitFor(() =>
      expect(seatCard("Alex")).toHaveAttribute("data-state", "voted"),
    );

    await user.click(
      within(voting).getByRole("button", { name: "Clear vote" }),
    );

    expect(
      screen.getByRole("button", { name: "Vote 5" }),
    ).toHaveAttribute("aria-pressed", "false");
    await waitFor(() =>
      expect(seatCard("Alex")).toHaveAttribute("data-state", "waiting"),
    );
    expect(
      within(voting).queryByRole("button", { name: "Clear vote" }),
    ).not.toBeInTheDocument();
  });

  it("keeps votes hidden, reveals results, and starts a new round", async () => {
    const user = userEvent.setup();
    const backend = createFakeBackend();
    backend.setMeId("u2");
    await backend.castVote("ABC234", "8");
    backend.setMeId("u1");
    renderRoom(backend);

    await screen.findByRole("heading", { name: "Sprint 42 planning" });

    expect(seatCard("Sam")).toHaveAttribute("data-state", "voted");
    expect(within(tableRegion()).queryByText("8")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Results" }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Vote 5" }));
    await waitFor(() =>
      expect(seatCard("Alex")).toHaveAttribute("data-state", "voted"),
    );

    const revealButton = within(tableRegion()).getByRole("button", {
      name: "Reveal votes",
    });
    await waitFor(() => expect(revealButton).toBeEnabled());
    await user.click(revealButton);

    const results = await screen.findByRole("region", { name: "Results" });
    expect(within(results).getByText("Average 6.5")).toBeInTheDocument();
    expect(within(results).getByText("No consensus")).toBeInTheDocument();
    expect(
      within(results).getByRole("listitem", { name: "5: 1 vote" }),
    ).toBeInTheDocument();
    expect(
      within(results).getByRole("listitem", { name: "8: 1 vote" }),
    ).toBeInTheDocument();

    expect(within(tableRegion()).getByText("6.5")).toBeInTheDocument();
    expect(within(tableRegion()).getByText("Average")).toBeInTheDocument();
    expect(
      within(screen.getByRole("main")).queryByRole("region", {
        name: "Results",
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Voting" }),
    ).not.toBeInTheDocument();

    await user.click(within(results).getByRole("button", { name: "New round" }));

    await waitFor(() =>
      expect(
        screen.queryByRole("region", { name: "Results" }),
      ).not.toBeInTheDocument(),
    );
    expect(
      await screen.findByRole("region", { name: "Voting" }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(seatCard("Alex")).toHaveAttribute("data-state", "waiting"),
    );
    expect(screen.queryByText("Voted")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Vote 5" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("does not show Reveal votes before anyone picks a card", async () => {
    renderRoom();

    await screen.findByRole("heading", { name: "Sprint 42 planning" });

    expect(
      within(tableRegion()).queryByRole("button", { name: "Reveal votes" }),
    ).not.toBeInTheDocument();
  });

  it("hides host controls from non-hosts and shows the waiting state", async () => {
    const backend = createFakeBackend();
    backend.setMeId("u2");
    renderRoom(backend);

    await screen.findByRole("heading", { name: "Sprint 42 planning" });

    expect(
      screen.queryByRole("button", { name: "Reveal votes" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "New round" }),
    ).not.toBeInTheDocument();

    await backend.castVote("ABC234", "5");
    backend.emit();

    expect(
      await within(tableRegion()).findByText("Waiting for the host…"),
    ).toBeInTheDocument();
    expect(
      within(tableRegion()).queryByRole("button", { name: "Reveal votes" }),
    ).not.toBeInTheDocument();
  });

  it("shows the waiting message to non-hosts after reveal", async () => {
    const backend = createFakeBackend();
    backend.setMeId("u2");
    backend.setRevealed(true);
    renderRoom(backend);

    expect(
      await screen.findByRole("region", { name: "Results" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Waiting for the host to start a new round."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "New round" }),
    ).not.toBeInTheDocument();
  });

  it("shows the reconnecting status and recovers to live", async () => {
    const backend = createFakeBackend();
    const originalSubscribe = backend.subscribe.bind(backend);
    let onStatus: ((status: RealtimeStatus) => void) | undefined;
    backend.subscribe = (code, handlers) => {
      onStatus = handlers.onStatus;
      return originalSubscribe(code, handlers);
    };

    renderRoom(backend);
    await screen.findByRole("heading", { name: "Sprint 42 planning" });
    expect(await screen.findByText("Live")).toBeInTheDocument();

    act(() => onStatus?.("reconnecting"));
    expect(screen.getByText("Reconnecting…")).toBeInTheDocument();

    act(() => onStatus?.("live"));
    expect(screen.getByText("Live")).toBeInTheDocument();
  });

  it("shows the join gate for invite links and joins with a name", async () => {
    const user = userEvent.setup();
    const backend = createFakeBackend();
    backend.setMeId("u3");
    renderRoom(backend);

    expect(
      await screen.findByRole("heading", { name: "Join Sprint 42 planning" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Room ABC234")).toBeInTheDocument();
    expect(screen.getByText("Enter your name to join.")).toBeInTheDocument();
    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
    expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("Your name"), "Jo");
    await user.click(screen.getByRole("button", { name: "Join room" }));

    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: "Join Sprint 42 planning" }),
      ).not.toBeInTheDocument(),
    );
    const table = tableRegion();
    expect(await within(table).findByText("Jo")).toBeInTheDocument();
    expect(seatNames()).toContain("Jo");
    expect(
      screen.queryByRole("complementary", { name: "Participants" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: /Participants/ }),
    ).not.toBeInTheDocument();
  });

  it("validates the name before joining", async () => {
    const user = userEvent.setup();
    const backend = createFakeBackend();
    backend.setMeId("u3");
    renderRoom(backend);

    await screen.findByRole("heading", { name: "Join Sprint 42 planning" });
    await user.click(screen.getByRole("button", { name: "Join room" }));

    expect(
      await screen.findByText("Enter a name between 1 and 40 characters."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Join Sprint 42 planning" }),
    ).toBeInTheDocument();
  });

  it("shows an inline error when the name is already taken", async () => {
    const user = userEvent.setup();
    const backend = createFakeBackend();
    backend.setMeId("u3");
    renderRoom(backend);

    await screen.findByRole("heading", { name: "Join Sprint 42 planning" });
    await user.type(screen.getByLabelText("Your name"), "Alex");
    await user.click(screen.getByRole("button", { name: "Join room" }));

    expect(
      await screen.findByText("That name is already taken in this room."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Join Sprint 42 planning" }),
    ).toBeInTheDocument();
  });

  it("offers takeover when the host is away and applies it", async () => {
    const user = userEvent.setup();
    const backend = createFakeBackend();
    backend.setMeId("u2");
    backend.setLastSeenAt("u1", new Date(Date.now() - 3 * 60_000));
    renderRoom(backend);

    expect(
      await screen.findByText("The host has been away for a while."),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Take over as host" }),
    );

    await waitFor(async () => {
      const snapshot = await backend.getRoom("ABC234");
      expect(snapshot.joined && snapshot.room.hostId).toBe("u2");
    });
    expect(
      await screen.findByText("You're the host now."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("The host has been away for a while."),
    ).not.toBeInTheDocument();
  });

  it("does not offer takeover while the host is online", async () => {
    const backend = createFakeBackend();
    backend.setMeId("u2");
    renderRoom(backend);

    await screen.findByRole("heading", { name: "Sprint 42 planning" });
    expect(
      screen.queryByText("The host has been away for a while."),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Take over as host" }),
    ).not.toBeInTheDocument();
  });

  it("confirms leaving and hands the host role to the next participant", async () => {
    const user = userEvent.setup();
    const backend = createFakeBackend();
    renderRoom(backend);

    await screen.findByRole("heading", { name: "Sprint 42 planning" });

    await user.click(screen.getByRole("button", { name: "Room menu" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Leave room" }),
    );

    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    expect(screen.getByText("Leave this room?")).toBeInTheDocument();
    expect(
      screen.getByText(/You'll hand off host to the next participant\./),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );
    expect(
      screen.getByRole("heading", { name: "Sprint 42 planning" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Room menu" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Leave room" }),
    );
    await user.click(await screen.findByRole("button", { name: "Leave" }));

    expect(await screen.findByText("Home route")).toBeInTheDocument();

    backend.setMeId("u2");
    const snapshot = await backend.getRoom("ABC234");
    expect(snapshot.joined && snapshot.room.hostId).toBe("u2");
  });

  it("does not promise a host handoff when the host is alone", async () => {
    const user = userEvent.setup();
    const backend = createFakeBackend();
    backend.setMeId("u2");
    await backend.leaveRoom("ABC234");
    backend.setMeId("u1");
    renderRoom(backend);

    await screen.findByRole("heading", { name: "Sprint 42 planning" });

    await user.click(screen.getByRole("button", { name: "Room menu" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Leave room" }),
    );

    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    expect(screen.getByText(/Your vote will be removed/)).toBeInTheDocument();
    expect(screen.queryByText(/hand off host/)).not.toBeInTheDocument();
  });

  it("votes with the number keys", async () => {
    const user = userEvent.setup();
    renderRoom();

    await screen.findByRole("heading", { name: "Sprint 42 planning" });
    await user.keyboard("6");

    expect(screen.getByRole("button", { name: "Vote 8" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await waitFor(() =>
      expect(seatCard("Alex")).toHaveAttribute("data-state", "voted"),
    );
  });

  it("ignores voting shortcuts while focus is in an input", async () => {
    const user = userEvent.setup();
    renderRoom();

    await screen.findByRole("heading", { name: "Sprint 42 planning" });

    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();

    try {
      await user.keyboard("5");

      expect(screen.getByRole("button", { name: "Vote 5" })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
      expect(seatCard("Alex")).toHaveAttribute("data-state", "waiting");
    } finally {
      input.remove();
    }
  });

  it("reveals and starts a new round with R and N", async () => {
    const user = userEvent.setup();
    renderRoom();

    await screen.findByRole("heading", { name: "Sprint 42 planning" });
    await user.keyboard("5");
    await waitFor(() =>
      expect(seatCard("Alex")).toHaveAttribute("data-state", "voted"),
    );

    await waitFor(() =>
      expect(
        within(tableRegion()).getByRole("button", { name: "Reveal votes" }),
      ).toBeEnabled(),
    );

    await user.keyboard("r");
    expect(
      await screen.findByRole("region", { name: "Results" }),
    ).toBeInTheDocument();

    await user.keyboard("n");
    await waitFor(() =>
      expect(
        screen.queryByRole("region", { name: "Results" }),
      ).not.toBeInTheDocument(),
    );
    expect(
      await screen.findByRole("region", { name: "Voting" }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(seatCard("Alex")).toHaveAttribute("data-state", "waiting"),
    );
  });

  it("ignores shortcuts while a dialog is open", async () => {
    const user = userEvent.setup();
    renderRoom();

    await screen.findByRole("heading", { name: "Sprint 42 planning" });
    await user.click(screen.getByRole("button", { name: "Room menu" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Leave room" }),
    );
    await screen.findByRole("alertdialog");

    await user.keyboard("5");

    expect(screen.queryByText("Voted")).not.toBeInTheDocument();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });
});

const PARTICIPANT_NAMES = [
  "Alex",
  "Sam",
  "Jo",
  "Kim",
  "Lee",
  "Max",
  "Nia",
  "Omar",
];

/** Seeds the fake backend with `count` participants (u1/u2 exist already). */
async function createBackendWithParticipants(
  count: number,
  meId = "u1",
): Promise<FakeBackend> {
  const backend = createFakeBackend();

  for (let index = 3; index <= count; index += 1) {
    backend.setMeId(`u${index}`);
    await backend.joinRoom("ABC234", PARTICIPANT_NAMES[index - 1]!);
  }

  backend.setMeId(meId);
  return backend;
}

describe("Table stage", () => {
  it.each([
    [2, ["top", "bottom"]],
    [4, ["top", "top", "bottom", "bottom"]],
    [6, ["top", "top", "right", "bottom", "bottom", "left"]],
    [
      8,
      [
        "top",
        "top",
        "top",
        "right",
        "bottom",
        "bottom",
        "bottom",
        "left",
      ],
    ],
  ] as const)(
    "renders %i unvoted seats with the expected edge distribution",
    async (count, edges) => {
      renderRoom(await createBackendWithParticipants(count));
      await screen.findByRole("heading", { name: "Sprint 42 planning" });

      const seats = seatElements();

      expect(seats).toHaveLength(count);
      expect(seats.map((seat) => seat.getAttribute("data-seat-edge"))).toEqual([
        ...edges,
      ]);

      for (const seat of seats) {
        expect(
          seat.querySelector('[data-slot="seat-card"]'),
        ).toHaveAttribute("data-state", "waiting");
      }

      expect(within(tableRegion()).queryByText("5")).not.toBeInTheDocument();
      expect(
        within(tableRegion()).getByText("Pick your card!"),
      ).toBeInTheDocument();
    },
  );

  it("grows the table as the seat count increases", async () => {
    const two = renderRoom(await createBackendWithParticipants(2));
    await screen.findByRole("heading", { name: "Sprint 42 planning" });
    const twoSeatWidth = Number.parseFloat(tableElement().style.width);

    two.unmount();

    renderRoom(await createBackendWithParticipants(8));
    await screen.findByRole("heading", { name: "Sprint 42 planning" });
    const eightSeatWidth = Number.parseFloat(tableElement().style.width);

    expect(seatElements()).toHaveLength(8);
    expect(eightSeatWidth).toBeGreaterThan(twoSeatWidth);
  });

  it("marks the current player and presence on the seats", async () => {
    const backend = await createBackendWithParticipants(6, "u3");
    backend.setLastSeenAt("u2", new Date(Date.now() - 3 * 60_000));
    renderRoom(backend);

    await screen.findByRole("heading", { name: "Sprint 42 planning" });

    const table = tableRegion();
    const seats = within(table).getAllByRole("listitem");

    expect(within(table).getAllByText("You")).toHaveLength(1);
    expect(within(seats[2]!).getByText("Jo")).toBeInTheDocument();
    expect(within(seats[2]!).getByText("You")).toBeInTheDocument();
    expect(within(seats[0]!).getByText("Host")).toBeInTheDocument();
    expect(within(seats[0]!).getByText("Online")).toBeInTheDocument();
    expect(within(seats[1]!).getByText("Away")).toBeInTheDocument();
    expect(within(table).queryAllByRole("button")).toHaveLength(0);
  });

  it("reveals voters' values and labels non-voters after reveal", async () => {
    const backend = await createBackendWithParticipants(3);
    await backend.castVote("ABC234", "5");
    backend.setMeId("u2");
    await backend.castVote("ABC234", "8");
    backend.setMeId("u1");
    backend.setRevealed(true);

    renderRoom(backend);
    await screen.findByRole("heading", { name: "Sprint 42 planning" });

    const seats = seatElements();

    expect(within(seats[0]!).getByText("5")).toBeInTheDocument();
    expect(
      seats[0]!.querySelector('[data-slot="seat-card"]'),
    ).toHaveAttribute("data-state", "value");
    expect(within(seats[1]!).getByText("8")).toBeInTheDocument();

    expect(within(seats[2]!).getByText("No vote")).toBeInTheDocument();
    expect(
      seats[2]!.querySelector('[data-slot="seat-card"]'),
    ).toHaveAttribute("data-state", "empty");
    expect(within(seats[2]!).queryByText("5")).not.toBeInTheDocument();
    expect(within(tableRegion()).getByText("6.5")).toBeInTheDocument();
    expect(within(tableRegion()).getByText("Average")).toBeInTheDocument();
  });

  it("shows no numeric votes when only question marks were played", async () => {
    const backend = createFakeBackend();
    await backend.castVote("ABC234", "?");
    backend.setMeId("u2");
    await backend.castVote("ABC234", "?");
    backend.setMeId("u1");
    backend.setRevealed(true);

    renderRoom(backend);
    await screen.findByRole("heading", { name: "Sprint 42 planning" });

    expect(within(tableRegion()).getByText("—")).toBeInTheDocument();
    expect(
      within(tableRegion()).getByText("No numeric votes"),
    ).toBeInTheDocument();

    const results = screen.getByRole("region", { name: "Results" });
    expect(within(results).getByText("No numeric votes")).toBeInTheDocument();
    expect(within(results).queryByText(/^Average/)).not.toBeInTheDocument();
    expect(
      within(results).queryByText("Consensus!"),
    ).not.toBeInTheDocument();
    expect(
      within(results).getByRole("listitem", { name: "?: 2 votes" }),
    ).toBeInTheDocument();
    expect(
      within(tableRegion()).getByText("Results. No numeric votes."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Voting" }),
    ).not.toBeInTheDocument();
  });

  it("shows the consensus value and label when every vote matches", async () => {
    const backend = createFakeBackend();
    await backend.castVote("ABC234", "5");
    backend.setMeId("u2");
    await backend.castVote("ABC234", "5");
    backend.setMeId("u1");
    backend.setRevealed(true);

    renderRoom(backend);
    await screen.findByRole("heading", { name: "Sprint 42 planning" });

    const table = tableRegion();
    expect(tableElement()).toHaveTextContent("5");
    expect(within(table).getByText("Consensus!")).toBeInTheDocument();

    const results = screen.getByRole("region", { name: "Results" });
    expect(within(results).getByText("Average 5.0")).toBeInTheDocument();
    expect(within(results).getByText("Consensus!")).toBeInTheDocument();
  });

  it("keeps the seat order stable when a vote is cast", async () => {
    const user = userEvent.setup();
    renderRoom(await createBackendWithParticipants(4));

    await screen.findByRole("heading", { name: "Sprint 42 planning" });

    expect(seatNames()).toEqual(["Alex", "Sam", "Jo", "Kim"]);

    await user.click(screen.getByRole("button", { name: "Vote 5" }));

    await waitFor(() =>
      expect(seatCard("Alex")).toHaveAttribute("data-state", "voted"),
    );
    expect(seatNames()).toEqual(["Alex", "Sam", "Jo", "Kim"]);
    expect(within(seatNamed("Alex")).getByText("Voted")).toBeInTheDocument();
  });

  it("announces the status and the revealed result in one live region", async () => {
    const user = userEvent.setup();
    const backend = createFakeBackend();
    backend.setMeId("u2");
    await backend.castVote("ABC234", "8");
    backend.setMeId("u1");
    renderRoom(backend);

    await screen.findByRole("heading", { name: "Sprint 42 planning" });
    const main = screen.getByRole("main");
    const liveRegions = () =>
      main.querySelectorAll<HTMLElement>('[aria-live], [role="status"]');

    expect(liveRegions()).toHaveLength(1);
    expect(liveRegions()[0]).toHaveTextContent("You haven't voted yet.");

    await user.click(screen.getByRole("button", { name: "Vote 5" }));
    const revealButton = within(tableRegion()).getByRole("button", {
      name: "Reveal votes",
    });
    await waitFor(() => expect(revealButton).toBeEnabled());
    await user.click(revealButton);

    const results = await screen.findByRole("region", { name: "Results" });
    expect(
      results.querySelector('[aria-live], [role="status"]'),
    ).not.toBeInTheDocument();

    expect(liveRegions()).toHaveLength(1);
    expect(liveRegions()[0]).toHaveTextContent(
      "Results. Average 6.5. No consensus.",
    );
  });

  it("exposes one h1, header/main landmarks, and a skip link", async () => {
    renderRoom();

    await screen.findByRole("heading", {
      name: "Sprint 42 planning",
      level: 1,
    });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("banner")).toBeInTheDocument();

    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("id", "main");
    expect(
      screen.getByRole("link", { name: "Skip to content" }),
    ).toHaveAttribute("href", "#main");
  });

  it("keeps seats out of the tab order and vote cards as pressed buttons", async () => {
    renderRoom();

    await screen.findByRole("heading", { name: "Sprint 42 planning" });

    for (const seat of seatElements()) {
      expect(seat).not.toHaveAttribute("tabindex");
      expect(
        seat.querySelector("button, a, input, select, textarea, [tabindex]"),
      ).toBeNull();
    }

    const five = within(screen.getByRole("region", { name: "Voting" })).getByRole(
      "button",
      { name: "Vote 5" },
    );
    expect(five).toHaveAttribute("aria-label", "Vote 5");
    expect(five).toHaveAttribute("aria-pressed", "false");
  });

  it("traps focus in the leave dialog and closes it with Escape", async () => {
    const user = userEvent.setup();
    renderRoom();

    await screen.findByRole("heading", { name: "Sprint 42 planning" });

    await user.click(screen.getByRole("button", { name: "Room menu" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Leave room" }),
    );

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.contains(document.activeElement)).toBe(true);

    await user.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);

    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument(),
    );
    expect(
      screen.getByRole("heading", { name: "Sprint 42 planning" }),
    ).toBeInTheDocument();
  });

  it("shows the reveal action to hosts and waiting to non-hosts", async () => {
    const hostBackend = await createBackendWithParticipants(2);
    await hostBackend.castVote("ABC234", "5");
    hostBackend.setMeId("u2");
    await hostBackend.castVote("ABC234", "8");
    hostBackend.setMeId("u1");

    const { unmount } = renderRoom(hostBackend);

    await screen.findByRole("heading", { name: "Sprint 42 planning" });
    expect(
      within(tableRegion()).getByRole("button", { name: "Reveal votes" }),
    ).toBeEnabled();
    expect(
      screen.queryByRole("button", { name: "New round" }),
    ).not.toBeInTheDocument();

    unmount();

    const guestBackend = await createBackendWithParticipants(2, "u2");
    await guestBackend.castVote("ABC234", "5");
    guestBackend.setMeId("u1");
    await guestBackend.castVote("ABC234", "8");
    guestBackend.setMeId("u2");

    renderRoom(guestBackend);

    await screen.findByRole("heading", { name: "Sprint 42 planning" });
    expect(
      within(tableRegion()).getByText("Waiting for the host…"),
    ).toBeInTheDocument();
    expect(
      within(tableRegion()).queryByRole("button", { name: "Reveal votes" }),
    ).not.toBeInTheDocument();
  });
});

describe("Table stage custom decks", () => {
  const tshirt = ["XS", "S", "M", "L", "XL", "?"];

  it("renders one vote card per custom deck value", async () => {
    const backend = createFakeBackend();
    backend.setDeck(tshirt);
    renderRoom(backend);

    await screen.findByRole("heading", { name: "Sprint 42 planning" });

    const voting = screen.getByRole("region", { name: "Voting" });
    expect(
      within(voting).getAllByRole("button", { name: /^Vote / }),
    ).toHaveLength(tshirt.length);
    expect(
      within(voting).getByRole("button", { name: "Vote XS" }),
    ).toBeInTheDocument();
    expect(
      within(voting).queryByRole("button", { name: "Vote 5" }),
    ).not.toBeInTheDocument();
  });

  it("maps number keys to custom deck positions", async () => {
    const user = userEvent.setup();
    const backend = createFakeBackend();
    backend.setDeck(tshirt);
    renderRoom(backend);

    await screen.findByRole("heading", { name: "Sprint 42 planning" });
    await user.keyboard("3");

    expect(screen.getByRole("button", { name: "Vote M" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await waitFor(() =>
      expect(seatCard("Alex")).toHaveAttribute("data-state", "voted"),
    );
  });

  it("shows non-numeric consensus on the table and results", async () => {
    const backend = createFakeBackend();
    backend.setDeck(["XS", "S", "M", "L", "XL"]);
    await backend.castVote("ABC234", "M");
    backend.setMeId("u2");
    await backend.castVote("ABC234", "M");
    backend.setMeId("u1");
    backend.setRevealed(true);

    renderRoom(backend);
    await screen.findByRole("heading", { name: "Sprint 42 planning" });

    const table = tableElement();
    expect(table).toHaveTextContent("M");
    expect(within(table).getByText("Consensus!")).toBeInTheDocument();

    const results = screen.getByRole("region", { name: "Results" });
    expect(within(results).getByText("Consensus!")).toBeInTheDocument();
    expect(within(results).queryByText(/^Average/)).not.toBeInTheDocument();
    expect(
      within(results).getByRole("listitem", { name: "M: 2 votes" }),
    ).toBeInTheDocument();
  });
});
