# Architecture — Planning Poker

The technical contract for the app. Setup and deployment live in [SETUP.md](SETUP.md); screen states and copy live in [UX.md](UX.md).

## 1. Overview

- A minimal planning poker room for small teams, **no account required**.
- Runs on free tiers: **GitHub Pages** for the static SPA + **Supabase Free** for Postgres, anonymous Auth, and Realtime.
- Core flow: create/join a room → pick cards → host reveals → results → new round.
- **Demo mode** runs without Supabase using `localStorage` + `BroadcastChannel`.

### Free-tier constraints

| Platform | Limit | Design consequence |
|---|---|---|
| Supabase Free | 500 MB DB, 5 GB egress, 50k MAU | Tiny rows; rooms deleted after 30 days |
| Supabase Realtime | 200 connections, 2M messages/month | One `rooms` channel per client; snapshots are refetched |
| Supabase Auth | ~30 anonymous sign-ins/hour/IP | Sessions persist; limit is adjustable |
| Supabase Free | Project pauses after 7 days of inactivity | Keep-alive workflow every 2 days |
| GitHub Pages | Static, no rewrites, 1 GB / 100 GB bandwidth | **HashRouter**, `base: "./"` |
| GitHub Actions | Scheduled workflows stop after 60 days of repo inactivity | Manual run or external scheduler |

## 2. Stack

- React 19 + TypeScript 7 + Vite 8
- Tailwind CSS 4 + shadcn/ui (Radix, CVA, `cn`, lucide-react, sonner)
- React Router 7 (`HashRouter`)
- `@supabase/supabase-js`
- Vitest 5 + React Testing Library + jsdom
- Self-hosted fonts: Inter + Space Grotesk

App components compose shadcn primitives; do not rewrite the UI primitives.

## 3. Component diagram

```text
Browser (GitHub Pages)
  React SPA
    HomePage / RoomPage
          │
          ▼
    useRoom ──► Backend interface
                  ├─ SupabaseBackend ── RPC + Realtime ──► Supabase
                  └─ LocalBackend ── localStorage + BroadcastChannel

GitHub Actions ──► GitHub Pages (static deploy)
              └──► Supabase REST (keep-alive ping)
```

## 4. Data model

### Supabase

```sql
-- One room = one estimation round.
create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null default 'Planning Poker',
  host_id uuid not null,
  revealed boolean not null default false,
  deck text[] not null
    default array['0','1','2','3','5','8','13','21','34','?']::text[],
  created_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now(),
  constraint rooms_code_format check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  constraint rooms_name_length check (char_length(name) between 1 and 60),
  constraint rooms_deck_check check (public.is_valid_deck(deck))
);

-- Anonymous identity scoped to a room.
create table public.participants (
  room_id uuid not null references public.rooms(id) on delete cascade,
  id uuid not null default auth.uid(),
  name text not null,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (room_id, id),
  constraint participants_name_length check (char_length(name) between 1 and 40)
);

create unique index participants_room_name_unique
  on public.participants (room_id, lower(name));

-- At most one vote per participant per room.
create table public.votes (
  room_id uuid not null,
  participant_id uuid not null,
  value text not null,
  updated_at timestamptz not null default now(),
  primary key (room_id, participant_id),
  constraint votes_value_length check (char_length(value) between 1 and 6),
  constraint votes_participant_fk foreign key (room_id, participant_id)
    references public.participants(room_id, id) on delete cascade
);
```

Notes:

- `rooms.host_id` has no FK (rooms ↔ participants would cycle); RPCs keep it valid.
- Room codes use 6 characters from a 32-character alphabet, excluding `I`, `O`, `0`, `1`.
- `rooms.deck` is fixed at creation: 2–12 unique values, 1–6 visible characters, trimmed, no commas. Default is Fibonacci.
- `cast_vote` validates the value against the room's deck; the `votes` table enforces the shared length rule.

### Local demo storage

- `pp:room:<CODE>` — `LocalRoomRecord` (room, deck, participants, votes).
- `pp:create-log` — ISO timestamps for the 10-rooms/hour limit.
- `sessionStorage` key `pp:user-id` — per-tab UUID (each tab is a participant).
- `localStorage` key `pp:name` — last name entered.

## 5. Backend contract

`src/lib/backend/types.ts`:

```ts
export interface RoomPreview {
  code: string;
  name: string;
}

export interface RoomView extends RoomPreview {
  id: string;
  revealed: boolean;
  hostId: string;
  canTakeHost: boolean;
  createdAt: string;
  deck: string[];
}

export interface CreateRoomInput {
  hostName: string;
  roomName?: string;
  /** Omit to use the default Fibonacci deck. */
  deck?: string[];
}

export interface ParticipantView {
  id: string;
  name: string;
  isHost: boolean;
  hasVoted: boolean;
  online: boolean;
  joinedAt: string;
}

export type RoomSnapshot =
  | { joined: false; room: RoomPreview; serverTime: string }
  | {
      joined: true;
      room: RoomView;
      me: { id: string; name: string; isHost: boolean; vote: string | null };
      participants: ParticipantView[];
      votes: Record<string, string> | null;
      serverTime: string;
    };

export interface Backend {
  readonly mode: "supabase" | "local";
  createRoom(input: CreateRoomInput): Promise<{ code: string }>;
  joinRoom(code: string, name: string): Promise<void>;
  getRoom(code: string): Promise<RoomSnapshot>;
  subscribe(
    code: string,
    handlers: { onChange: () => void; onStatus?: (status: RealtimeStatus) => void },
  ): () => void;
  castVote(code: string, value: string): Promise<void>;
  clearVote(code: string): Promise<void>;
  revealVotes(code: string): Promise<void>;
  newRound(code: string): Promise<void>;
  leaveRoom(code: string): Promise<void>;
  takeHost(code: string): Promise<void>;
  heartbeat(code: string): Promise<void>;
}
```

Rules:

- `votes` is non-null only after reveal; `me.vote` is always the caller's own vote.
- `participants[].hasVoted` reveals participation, never the value.
- `canTakeHost` means the caller is not the host and the host has been offline > 2 minutes (or left).
- `getRoom` is read-only; `heartbeat` is the only periodic `last_seen_at` writer.
- `subscribe` is active only after joining.

## 6. Snapshot JSON (`get_room_state`)

Joined, before reveal:

```json
{
  "joined": true,
  "room": {
    "id": "0f6c5c1e-...",
    "code": "ABC234",
    "name": "Sprint 42 planning",
    "revealed": false,
    "hostId": "user-uuid",
    "canTakeHost": false,
    "createdAt": "2026-01-01T09:55:00.000Z",
    "deck": ["0", "1", "2", "3", "5", "8", "13", "21", "34", "?"]
  },
  "me": { "id": "user-uuid", "name": "Alex", "isHost": true, "vote": "5" },
  "participants": [
    {
      "id": "user-uuid",
      "name": "Alex",
      "isHost": true,
      "hasVoted": true,
      "online": true,
      "joinedAt": "2026-01-01T09:55:00.000Z"
    }
  ],
  "votes": null,
  "serverTime": "2026-01-01T10:00:00.000Z"
}
```

After reveal, `votes` is a `participantId → value` map, e.g. `{ "user-uuid": "5" }`.

## 7. Supabase RPCs

All room functions are `security definer` with `set search_path = public`; `is_valid_deck` is a pure `immutable` helper used by the `rooms` check constraint.

| Function | Purpose | Execute |
|---|---|---|
| `generate_room_code() returns text` | 6-character code using `random()` | Internal |
| `is_valid_deck(p_deck text[]) returns boolean` | Deck validation (2–12 unique values, 1–6 chars) | Internal |
| `create_room(p_host_name, p_room_name default 'Planning Poker', p_deck default null) returns text` | Create room + host; null deck → Fibonacci; 10 rooms/hour/user; cleanup > 30 days | `authenticated` |
| `join_room(p_code, p_name) returns void` | Join/rejoin; unique name per room; empty room claims host | `authenticated` |
| `get_room_state(p_code) returns jsonb` | Snapshot; read-only | `authenticated` |
| `cast_vote(p_code, p_value) returns void` | Upsert a vote; value must be in `room.deck`; blocked after reveal | `authenticated` |
| `clear_vote(p_code) returns void` | Delete own vote; blocked after reveal | `authenticated` |
| `reveal_votes(p_code) returns void` | Host reveals | `authenticated` |
| `new_round(p_code) returns void` | Host clears votes and hides them | `authenticated` |
| `leave_room(p_code) returns void` | Leave; host passes to earliest participant | `authenticated` |
| `take_host(p_code) returns void` | Take host after 2 minutes offline | `authenticated` |
| `heartbeat(p_code) returns void` | Update `last_seen_at` + `last_activity_at` | `authenticated` |
| `is_room_member(uuid)` / `is_room_revealed(uuid)` | RLS helpers (avoid recursion) | `authenticated` |

Validation:

- Code: `upper(btrim())`, regex `^[A-HJ-NP-Z2-9]{6}$`.
- Person name: 1–40 characters after trim; room name: 1–60 (empty → `Planning Poker`).
- Deck: 2–12 unique values (case-insensitive), 1–6 visible characters, trimmed, no commas.
- Vote: must equal a value in `rooms.deck`; otherwise `INVALID_VOTE`.
- Every mutation updates `rooms.last_activity_at`, so one Realtime event is enough.

## 8. RLS, grants, and security

```sql
alter table public.rooms enable row level security;
alter table public.participants enable row level security;
alter table public.votes enable row level security;

create policy rooms_select_members on public.rooms
  for select to authenticated
  using (public.is_room_member(id));

create policy participants_select_members on public.participants
  for select to authenticated
  using (public.is_room_member(room_id));

create policy votes_select_own_or_revealed on public.votes
  for select to authenticated
  using (
    public.is_room_member(room_id)
    and (participant_id = auth.uid() or public.is_room_revealed(room_id))
  );

-- No write policies: all writes go through RPCs.
-- anon gets only SELECT on rooms, solely for the keep-alive ping.
revoke all on public.rooms, public.participants, public.votes
  from anon, authenticated;
grant select on public.rooms to anon;
grant select on public.rooms, public.participants, public.votes to authenticated;
```

Notes:

- RLS is the security boundary; the anon key is public by design.
- `anon` has no RLS policy, so its SELECT on `rooms` returns zero rows. Do not add an anon policy.
- `revoke all` also removes Supabase's default `TRUNCATE`/`REFERENCES`/`TRIGGER` grants.
- Anonymous users get the `authenticated` Postgres role, so `to authenticated` policies apply.
- Realtime subscribes only to `rooms`; `participants`/`votes` policies are defense-in-depth.
- The service role key must never appear in the client.

## 9. Realtime

- Only `rooms` is in the `supabase_realtime` publication.
- `SupabaseBackend` subscribes to one channel, `room:<roomId>`, filtered by `id=eq.<roomId>`.
- Every mutation bumps `rooms.last_activity_at`; an event is only a signal.
- The client debounces 150 ms and refetches `getRoom(code)`; payloads are ignored.
- Postgres Changes does not apply RLS to DELETE events; because only `rooms` is published and payloads are ignored, no vote data leaks.
- Status mapping: `SUBSCRIBED → live`, `CHANNEL_ERROR/TIMED_OUT → reconnecting`, `CLOSED → offline`.

## 10. Local demo backend

- Same `Backend` interface, no network.
- Rooms persist in `localStorage`; cross-tab sync uses `BroadcastChannel("pp:room:<CODE>")` with a `storage` fallback.
- Heartbeat every 30 s; online window 90 s; host takeover after 2 minutes offline.
- Per-tab user ID in `sessionStorage`, so each tab is a participant.
- Limits: 10 rooms/hour/user; rooms older than 30 days are removed.
- No multi-device sync; intended for development, demos, and tests.

## 11. Scoring and results

`computeStats(votes, deck)` in `src/lib/stats.ts`:

- Distribution includes every voted value, ordered by the room deck; unknown values go last alphabetically.
- Numeric values are plain decimals (`-?\d+(\.\d+)?`); `?`, T-shirt labels, and other text are ignored for average/median.
- `consensus` is true when every vote is identical, including non-numeric decks.
- Table result: the shared value when consensus (except `?`), otherwise the one-decimal average; `—` / `No numeric votes` when no numeric values exist.
- Results bar: `Average {value}` when numeric votes exist, plus `Consensus!` / `No consensus`; a `?`-only round reports `No numeric votes`.

## 12. Error codes

`src/lib/backend/types.ts`:

```ts
export const BACKEND_ERROR_CODES = [
  "ROOM_NOT_FOUND", "INVALID_CODE", "INVALID_NAME", "INVALID_ROOM_NAME",
  "INVALID_DECK", "INVALID_VOTE", "NAME_TAKEN", "NOT_JOINED", "NOT_HOST",
  "ROOM_REVEALED", "HOST_ACTIVE", "RATE_LIMITED", "AUTH_REQUIRED",
  "AUTH_DISABLED", "NETWORK", "UNKNOWN",
] as const;
```

`src/lib/errors.ts` maps codes to English UI messages. Raw Postgres errors are never rendered.

## 13. UI architecture

- `main.tsx` → `BackendProvider` → `App` (HashRouter) → pages.
- `useRoom(code)` owns `loading | error | ready`, `pending`, `realtimeStatus`, the snapshot, actions, heartbeat, and realtime refetch.
- Actions call the backend then `refresh()`; failures become toasts or inline errors.
- No global state library; hooks and props are enough.
- Room components: `RoomTopBar`, `TableStage`, `Seat`, `BottomDeck`, `VoteCard`, `ResultsBar`, `JoinGate`, `HostAwayBanner`.
- Shared components: `Logo`, `CopyButton`, `StatusDot`, `DemoModeBanner`, `ErrorState`; layout: `AppShell`.

## 14. Testing

| Type | Tool | Scope |
|---|---|---|
| Unit | Vitest | room code, deck presets/validation, stats, results, seat layout |
| Backend | Vitest | LocalBackend lifecycle/voting/decks; Supabase error mapping |
| Component | RTL + fake backend | HomePage, RoomPage, join gate, seats, results, keyboard |
| Demo E2E | Browser | two tabs, hidden votes, reveal, host handoff, responsive |
| Manual | Supabase | two anonymous users, RLS, Realtime, migrations, custom decks |

Current suite: **174 tests**. Gate: `npm run typecheck && npm test && npm run build`.

## 15. Deployment

- GitHub Pages serves `dist/`; Vite uses `base: "./"` and the app uses `HashRouter`, so no `404.html` is needed.
- `.github/workflows/deploy.yml`: `npm ci` → `npm run build` with Supabase secrets → Pages deploy.
- `.github/workflows/keepalive.yml`: every 2 days, `GET /rest/v1/rooms?select=id&limit=1` with the anon key.
- Full steps, verification queries, and troubleshooting: [SETUP.md](SETUP.md).

## 16. Project structure

```text
src/
  components/
    layout/AppShell.tsx
    room/{BottomDeck,HostAwayBanner,JoinGate,ResultsBar,RoomTopBar,Seat,TableStage,VoteCard}.tsx
    shared/{CopyButton,DemoModeBanner,ErrorState,Logo,StatusDot}.tsx
    ui/                         # shadcn primitives
  hooks/useRoom.ts
  lib/
    backend/{BackendProvider,factory,localBackend,supabaseBackend,types}.ts(x)
    {deck,env,errors,result,roomCode,roomInvite,seatLayout,session,stats,supabase,utils,voteStatus}.ts
  pages/{HomePage,NotFoundPage,RoomPage}.tsx
  test/{fakeBackend,render,routing,demoMode}.ts(x)
  App.tsx  main.tsx  index.css
supabase/migrations/{0001_schema,0002_functions,0003_custom_decks}.sql
.github/workflows/{deploy,keepalive}.yml
docs/{ARCHITECTURE,SETUP,UX,CHANGELOG}.md
```

## 17. Out of scope

- Story backlog / multiple stories per room
- Observer mode, timer, session history/export
- Changing a room's deck after creation
- Email login, accounts, advanced roles
- i18n, light mode, native mobile app

## 18. Decisions

| Decision | Rationale |
|---|---|
| Snapshot RPC + Realtime invalidation | Avoids incremental merges and keeps hidden votes hidden |
| Security definer RPCs for all mutations | Centralized validation/permissions; simple RLS |
| Per-room decks, Fibonacci default | Covers other scales while keeping the familiar default |
| Anonymous Auth | RLS can use `auth.uid()` without a login screen |
| HashRouter + `base: "./"` | GitHub Pages cannot rewrite routes |
| Local demo backend | Development/preview without Supabase |
| Heartbeat 30 s, online 90 s, takeover 2 min | Balance accuracy and Realtime load |
| Rooms published only | One signal; no vote payloads |
