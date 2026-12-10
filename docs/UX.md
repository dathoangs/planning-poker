# UX — Planning Poker

Interface contract: routes, layout, states, English copy, responsive behavior, and accessibility. The UI is **English only**.

## 1. Principles

- **One job per screen:** enter room → vote → reveal → new round.
- **Never expose votes before reveal;** show only who has voted.
- **No login:** enter a name; remember it in the browser.
- **One table in one viewport:** the table, seats, and bottom action swap content instead of stacking panels.
- **Clear states:** loading, not joined, voting, revealed, host away, disconnected.
- **Accessible by default:** landmarks, one `h1`, live regions, keyboard shortcuts, reduced motion.

## 2. Routes

| Route | Screen | Notes |
|---|---|---|
| `#/` | HomePage | Create or join a room |
| `#/room/:code` | RoomPage | 6-character code; shareable deep link |
| `*` | NotFoundPage | Link back home |

`HashRouter` is used because GitHub Pages cannot rewrite routes.

## 3. Visual language

| Token | Value | Used for |
|---|---|---|
| `background` | `oklch(0.14 0.02 160)` | Page |
| `foreground` | `oklch(0.96 0.01 90)` | Text |
| `card` | `oklch(0.18 0.025 160)` | Panels and table |
| `primary` | `oklch(0.82 0.13 82)` (amber) | CTAs, selected card |
| `accent` | `oklch(0.75 0.12 155)` (mint) | Online, consensus |
| `destructive` | `oklch(0.62 0.21 25)` | Errors, leave |
| Vote card | cream `#F7F3E8`, text `#15201A` | Playing cards |

- Display font: **Space Grotesk** for headings, room name, card values.
- Body font: **Inter**.
- Panel radius 16 px; vote card 14 px; buttons 10 px.
- Subtle radial glow near the top; avoid heavy gradients.
- `prefers-reduced-motion` disables lift/flip/pulse animations.

## 4. HomePage

### Layout

```text
┌──────────────────────────────────────────────────────────────┐
│ ♠ Planning Poker                              [Demo mode]    │
│                                                              │
│                 NO LOGIN · FREE FOREVER                      │
│            Estimate together. Decide faster.                │
│   A tiny planning poker room for your team. Share a link,    │
│   pick your cards, and get to a number — no accounts.        │
│                                                              │
│   Your name                                                  │
│   [e.g. Alex                                               ] │
│                                                              │
│   ┌────────────────────────┐   ┌────────────────────────┐   │
│   │ Start a room           │   │ Join a room            │   │
│   │ Room name (optional)   │   │ Room code              │   │
│   │ [e.g. Sprint 42      ] │   │ [ABC234              ] │   │
│   │ Card deck              │   │                        │   │
│   │ [Fibonacci (0,1,2,…) v]│   │                        │   │
│   │ [Create room]          │   │ [Join room]            │   │
│   └────────────────────────┘   └────────────────────────┘   │
│                                                              │
│      Custom decks · Hidden votes · Realtime                  │
│      Planning Poker · Free on GitHub Pages + Supabase         │
└──────────────────────────────────────────────────────────────┘
```

### Content

- `Your name` is shared by both forms (1–40 chars, prefilled from `localStorage`). Name errors render directly below this field and move focus to it.
- **Start a room**
  - `Room name (optional)` (≤ 60, placeholder `e.g. Sprint 42 planning`)
  - `Card deck` select: `Fibonacci` (default, `0,1,2,3,5,8,13,21,34,?`), `T-shirt sizes` (`XS,S,M,L,XL,?`), `Powers of 2` (`0,1,2,4,8,16,32,64,?`), `Custom…`
  - `Custom cards` appears for Custom: comma-separated, 2–12 unique values, 1–6 characters each
  - Button: `Create room` / `Creating…`
- **Join a room**
  - `Room code` (6 chars, auto-uppercase, placeholder `ABC234`)
  - Button: `Join room` / `Joining…`
- Footnote: `Your name is saved in this browser.`
- Trust line: `Custom decks · Hidden votes · Realtime`
- Footer: `Planning Poker · Free on GitHub Pages + Supabase`

### States

| State | Display |
|---|---|
| Name empty/too long | `Enter a name between 1 and 40 characters.` |
| Room name too long | `Room name must be 60 characters or fewer.` |
| Invalid custom deck | `Choose 2–12 unique cards of 1–6 characters each.` |
| Invalid code | `Room codes are 6 characters.` |
| Room missing | `Room not found. Check the code and try again.` |
| Duplicate name | `That name is already taken in this room.` |
| Submitting | Buttons disabled + spinner + loading label |
| Rate limit | `Too many rooms created. Try again later.` |

## 5. RoomPage

The room is a full-height shell: skip link, 64 px top bar, slim demo strip, scrollable stage, and a bottom deck/results region. No page footer.

- **Top bar:** logo, room name (`h1`), realtime status, display-only code chip (≥ 768 px), one `Copy invite link`, `⋯` room menu.
- **Stage:** max width 1100 px; table + seat ring centered between top bar and bottom region. The stage is the only page scroller.
- **Seats:** ring around the four edges of a rounded-rectangle table. The table grows with participant count; the ring never scrolls. Seat order is host → `joinedAt` → name and does not change when a vote arrives.
- **Seat content:** 48×80 card, name, `Host`/`You` badges, `Online`/`Away`, and a text `Voted` indicator. After reveal, voters show their value; non-voters show a dimmed `No vote`.
- **Table:** `Pick your card!` (plus invite hint when alone), host's `Reveal votes` after at least one vote, `Waiting for the host…` for non-hosts, or the result (value + `Consensus!`/`Average`/`No numeric votes`).
- **Bottom deck:** one 48×80 card per room deck value while voting, plus `Clear vote` when the current player voted. Longer custom labels shrink to fit.
- **Results bar:** distribution bars in deck order, `Average {value}` when numeric votes exist, `Consensus!`/`No consensus`, and host `New round` or the non-host waiting copy.

### Screen states

| State | Table | Bottom |
|---|---|---|
| Loading | Skeleton panels (`Loading room…`) | — |
| Room not found | `Room not found` + `Check the code or ask for a new invite link.` + `Back to home` | — |
| Not joined | JoinGate | — |
| Joined, no votes | `Pick your card!`; sr `No votes yet. Pick a card to start.` | Deck |
| Voting | Host: `Reveal votes` after the first vote; non-host: `Waiting for the host…`; sr `{n} of {m} voted` | Deck |
| Everyone voted, hidden | Same as voting; sr waiting-for-host copy | Deck |
| Revealed | Big result + label; seat values / `No vote` | ResultsBar |
| Host away | Slim banner above the stage | Unchanged |
| Reconnecting | Top-bar `Reconnecting…`; table keeps content | Unchanged |
| Single participant | `Pick your card!` + `You're the only one here. Share the invite link.` | Deck |

### Responsive

| Breakpoint | Changes |
|---|---|
| `< 640` | Top bar hides wordmark and code chip; invite is icon-only; deck scrolls horizontally with snap + edge fade; stage may scroll vertically |
| `640–1023` | Wordmark, invite label, and code chip visible; deck centered when it fits |
| `≥ 1024` | Room content max 1100 px; table ring max 960 px; deck centered |

- The seat ring must never scroll; if the viewport is too small, the stage scrolls as a whole.
- The deck and results distribution may scroll horizontally on narrow screens.
- Safe-area insets pad the top bar and bottom region.

## 6. Main flows

### Create

1. Enter name, optional room name, choose deck.
2. `Create room` → save name, call `createRoom({ hostName, roomName, deck })`.
3. Navigate to `#/room/<code>`; load the snapshot as host.
4. Errors keep the form and inputs.

### Join

1. Enter code (auto-uppercase) and name.
2. `Join room` → `joinRoom(code, name)` → load snapshot.
3. Duplicate name → inline `That name is already taken in this room.`

### Vote

1. Click a card → optimistic selection.
2. `castVote(code, value)` → snapshot refresh; others see only `Voted`.
3. Click the selected card again → `clearVote`.
4. Error → revert selection + toast. Never show another player's value before reveal.

### Reveal

1. Host clicks `Reveal votes` after at least one vote.
2. `revealVotes(code)` → snapshot includes all votes.
3. Everyone sees cards, distribution, average/consensus; non-host sees waiting copy.

### New round

1. Host clicks `New round`.
2. `newRound(code)` → votes deleted, `revealed = false`.
3. Everyone returns to the voting state.

### Take over host

1. Host offline > 2 minutes → `canTakeHost = true`.
2. Non-host sees `The host has been away for a while.` + `Take over as host`.
3. Success moves host controls; toast `You're the host now.`
4. If the host returns first → `HOST_ACTIVE`.

### Leave / refresh

- `⋯ → Leave room` opens a confirmation dialog; leaving removes the vote and hands host to the next participant if needed.
- Supabase sessions persist on refresh; if the participant row exists, the user returns to the room.
- Demo mode keeps `pp:user-id` in `sessionStorage`; closing the tab starts a new participant.

## 7. Copy deck

### Shared

- `Planning Poker`
- `Estimate together. Decide faster.`
- `A tiny planning poker room for your team. Share a link, pick your cards, and get to a number — no accounts required.`

### Home

- `NO LOGIN · FREE FOREVER`, `Start a room`, `Join a room`, `Your name`, `e.g. Alex`
- `Room name (optional)`, `e.g. Sprint 42 planning`
- `Card deck`, `Fibonacci`, `T-shirt sizes`, `Powers of 2`, `Custom…`
- `Custom cards`, `Choose 2–12 unique cards of 1–6 characters each.`
- `Create room` / `Creating…`, `Room code`, `ABC234`, `Join room` / `Joining…`
- `Your name is saved in this browser.`
- `Custom decks · Hidden votes · Realtime`
- `Demo mode — rooms are stored in this browser. Configure Supabase to sync across devices.`

### Room

- `Copy invite link`, `Invite link copied.`
- `Live`, `Reconnecting…`, `Offline`, `Connecting…`
- `Host`, `You`, `Online`, `Away`, `Voted`, `No vote`
- `Pick your card!`, `Reveal votes` / `Revealing…`, `Waiting for the host…`
- `Clear vote`, `Vote {value}`
- `Results`, `Distribution`, `Average {value}`, `Consensus!`, `No consensus`, `No numeric votes`
- `New round` / `Starting…`, `Waiting for the host to start a new round.`
- `The host has been away for a while.`, `Take over as host` / `Taking over…`, `You're the host now.`
- `Room {code}`, `Join {roomName}`, `Enter your name to join.`, `Back to home`
- `Leave room`, `Leave this room?`, `Your vote will be removed. You can rejoin with the code.`
- `You'll hand off host to the next participant.`, `Cancel`, `Leave`, `You left the room.`

### Errors

- `Room not found`, `Check the code or ask for a new invite link.`, `Something went wrong`
- `Enter a name between 1 and 40 characters.`
- `Room name must be 60 characters or fewer.`
- `Room codes are 6 characters.`
- `Choose 2–12 unique cards of 1–6 characters each.`
- `That name is already taken in this room.`
- `Only the host can do that.`
- `Votes are already revealed. Start a new round to vote again.`
- `Too many rooms created. Try again later.`

## 8. Accessibility and keyboard

- One `h1` per page, `header`/`main` landmarks, and a skip link.
- One polite live region announces vote status and the revealed result.
- Vote cards are `<button>` with `aria-pressed` and `aria-label="Vote {value}"`.
- Seats are not focusable and contain no controls; state is text + icon, not color alone.
- The leave dialog uses a Radix focus trap; `Esc` closes it.
- Shortcuts are ignored while focus is in `input`, `textarea`, `select`, `[contenteditable]`, or an open dialog.
- `prefers-reduced-motion` disables animation.

| Key | Action | Condition |
|---|---|---|
| `1`…`9` | Vote the 1st–9th card in the room deck | Joined, not revealed |
| `0` | Vote the 10th card (`?` in the default deck) | Same; no-op if the deck has fewer than 10 cards |
| `R` | Reveal votes | Host, not revealed, at least 1 vote |
| `N` | New round | Host, revealed |
| `Esc` | Close dialog | — |

## 9. Out of scope for UI

- Story backlog, observer, timer, history/export
- Changing a room's deck after creation
- Login, accounts, advanced roles
- i18n, light mode, native mobile app
- Chat, emoji reactions, sound, onboarding tour
