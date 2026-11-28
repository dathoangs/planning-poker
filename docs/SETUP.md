# Setup Guide — Planning Poker

Everything needed to run the app locally, connect Supabase, and deploy to GitHub Pages.

## 1. Requirements

| Tool | Required |
|---|---|
| Node.js | ≥ 22 |
| npm | ≥ 10 |
| Git | ≥ 2.40 |
| Browser | Chrome, Chromium, Firefox, or Safari |

Docker, the Supabase CLI, and a paid host are **not** required. Migrations run in the Supabase SQL Editor.

## 2. Quick start (demo mode)

```bash
npm install
npm run dev
```

Open `http://localhost:5173`. Without Supabase environment variables the app runs in **demo mode**:

- Rooms are stored in `localStorage` and synced across tabs in the same browser.
- No account, network, or Supabase project is used.
- Data does not sync across devices.

A “Demo mode” badge is shown in the UI.

Production build:

```bash
npm run typecheck
npm test
npm run build
npm run preview
```

## 3. Supabase (multi-device)

### 3.1 Create a project

1. Sign in at <https://supabase.com>.
2. Create a project on the **Free** plan.
3. Pick a region close to your team and wait for provisioning.

### 3.2 Enable anonymous sign-ins

**Authentication → Providers → Anonymous sign-ins → Enable → Save.**

The app calls `signInAnonymously()` on first use. Anonymous users get the `authenticated` Postgres role with `is_anonymous = true`. The default rate limit is about 30 sign-ins/hour/IP; raise it in Auth settings if a team shares one network.

### 3.3 Run migrations

Open the **SQL Editor** and run, in order:

1. `supabase/migrations/0001_schema.sql` — tables, RLS helpers, policies, grants
2. `supabase/migrations/0002_functions.sql` — RPCs
3. `supabase/migrations/0003_custom_decks.sql` — per-room deck column and RPC updates

The files are idempotent where practical and can be re-run. 0003 replaces `create_room`, `get_room_state`, and `cast_vote`, so it must run after 0002.

Verify:

```sql
-- Three tables, RLS enabled
select relname, relrowsecurity
from pg_class
where relname in ('rooms', 'participants', 'votes');

-- Only rooms is published
select schemaname, tablename
from pg_publication_tables
where pubname = 'supabase_realtime';

-- One SELECT policy per table
select tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
order by tablename, policyname;

-- RPC signatures
select p.proname, pg_get_function_identity_arguments(p.oid) as args
from pg_proc p
where p.pronamespace = 'public'::regnamespace
  and p.proname in (
    'generate_room_code', 'create_room', 'join_room', 'get_room_state',
    'cast_vote', 'clear_vote', 'reveal_votes', 'new_round',
    'leave_room', 'take_host', 'heartbeat'
  )
order by p.proname;

-- Custom-deck column
select column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and table_name = 'rooms'
  and column_name = 'deck';
```

Expected:

- `rooms`, `participants`, `votes` exist with RLS enabled.
- Only `rooms` is in `supabase_realtime`.
- Three SELECT policies; no write policies.
- `create_room` has `p_host_name, p_room_name, p_deck`.
- `rooms.deck` is `text[]`.

Grants after 0001 + the keep-alive grant:

- `anon`: `SELECT` on `rooms` only.
- `authenticated`: `SELECT` on all three tables.
- No `TRUNCATE`/`REFERENCES`/`TRIGGER` for either role.

### 3.4 Configure `.env.local`

Create `.env.local` in the repository root:

```dotenv
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon-public-key>
```

Copy both values from **Project Settings → API**. Use the **anon public** key; never put the `service_role` key in the frontend.

Optional server-side variable:

```dotenv
SUPABASE_DB_URL=postgresql://postgres:<password>@<host>:5432/postgres
```

`SUPABASE_DB_URL` has no `VITE_` prefix and is never shipped to the client. It is only for running migrations from a terminal instead of the SQL Editor.

Restart the dev server after editing env values. The demo badge disappears when Supabase is configured.

### 3.5 Two-user smoke test

Use a normal window plus an incognito window (or two browsers). Two tabs in the same browser share the anonymous session, so they are the same user.

1. **Create:** enter a name, pick a deck (Fibonacci is the default), create a room.
2. **Invite:** copy the invite link.
3. **Join:** open the link in the second window, enter a different name, join.
4. **Deck:** both windows show the same cards, including custom decks.
5. **Votes:** vote on both sides; each sees only `Voted` for the other.
6. **Reveal:** the host reveals; both see cards, distribution, average/consensus.
7. **New round:** the host starts a new round; votes disappear.
8. **Refresh:** both windows return to the room.
9. **Leave:** the other participant sees the seat disappear; if the host leaves, host is handed off.

`http://localhost:5173` and `http://127.0.0.1:5173` are different origins, so they also work as two independent anonymous users.

## 4. Deploy to GitHub Pages

1. Create a GitHub repository and push `main`.
2. **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. **Settings → Secrets and variables → Actions**: add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. Push to `main` or run the **Deploy to GitHub Pages** workflow manually.

The site URL looks like:

```text
https://<your-account>.github.io/planning-poker/#/room/ABC234
```

The app uses `base: "./"` and `HashRouter`, so no `404.html` rewrite is needed and the repository name does not matter.

### Keep-alive

Supabase Free pauses a project after **7 days of inactivity**. `.github/workflows/keepalive.yml` calls the REST endpoint every 2 days:

```text
GET /rest/v1/rooms?select=id&limit=1
```

`anon` has `SELECT` on `rooms` only so the request is authorized; RLS has no anon policy, so it returns `[]`, which still counts as project activity. Without the grant, newer projects return 401/403 and the ping does nothing.

GitHub disables scheduled workflows after **60 days of repository inactivity**. Make a commit, run the workflow manually, or use an external scheduler such as cron-job.org.

## 5. Environment variables

| Variable | Required | Where | Notes |
|---|---|---|---|
| `VITE_SUPABASE_URL` | Multi-device mode | `.env.local`, Actions secret | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Multi-device mode | `.env.local`, Actions secret | Public anon key; RLS protects data |
| `SUPABASE_DB_URL` | Optional | `.env.local` only | Postgres URI for terminal migrations; never shipped |
| `SUPABASE_SERVICE_ROLE_KEY` | **Never** | — | Must never appear in the client |

`VITE_` variables are exposed to the browser. `.env.local` is ignored by git; `.env.example` is the committed template.

Supabase is deprecating legacy `anon`/`service_role` JWT keys (disablement starts in early 2027). For a new project, use a publishable `sb_publishable_…` key as `VITE_SUPABASE_ANON_KEY`; RLS policies and RPC grants target Postgres roles and do not change.

## 6. Scripts

```bash
npm run dev        # start Vite
npm run typecheck  # TypeScript project build
npm test           # Vitest once
npm run test:watch # Vitest watch mode
npm run build      # typecheck + production bundle
npm run preview    # preview dist/
```

## 7. Troubleshooting

**`npm install` fails** — use Node ≥ 22, do not use `sudo`, and ensure the project folder is owned by your user.

**Port 5173 is in use** — `npm run dev -- --port 5174`, or stop the other process.

**App still shows “Demo mode”** — `.env.local` must be in the repo root, variable names must start with `VITE_`, and the dev server must be restarted.

**`AUTH_DISABLED`** — enable Anonymous sign-ins in Supabase Auth → Providers.

**`ROOM_NOT_FOUND` when joining** — check the code and confirm `VITE_SUPABASE_URL` points at the project where migrations ran.

**Realtime stays “Reconnecting”** — confirm `rooms` is in the `supabase_realtime` publication, RLS SELECT policies exist, and the project is not paused.

**Two tabs act as the same user** — Supabase sessions use `localStorage`, shared by tabs. Use incognito or a second browser.

**Blank page on GitHub Pages** — confirm Pages uses GitHub Actions, the deploy workflow succeeded, `base: "./"` is set, and the URL uses `/#/room/...`.

**Supabase project paused** — restore it in the dashboard and check the keep-alive workflow.

**Line endings** — `.gitattributes` pins LF. If committing from another machine, set `git config core.autocrlf input`.

## 8. Security checklist

- [ ] `.env.local` is not committed.
- [ ] No `service_role` key in the client or repository.
- [ ] RLS is enabled on `rooms`, `participants`, and `votes`.
- [ ] All mutations go through `security definer` RPCs.
- [ ] `anon` has only `SELECT` on `rooms` (keep-alive); no anon RLS policy exists.
- [ ] Realtime subscribes only to `rooms`; votes are never in payloads.
- [ ] Room creation is limited to 10/hour/user; old rooms are cleaned after 30 days.
- [ ] Migrations 0001–0003 have run against the deployed project.

## 9. Free-tier budget

| Service | Free limit | Project impact |
|---|---|---|
| Supabase DB | 500 MB | Tiny text data; rooms cleaned after 30 days |
| Supabase egress | 5 GB/month | Small snapshots; debounced refetches |
| Supabase MAU | 50,000 | Anonymous users count; far above team size |
| Supabase Realtime | 200 concurrent connections, 2M messages/month | One `rooms` channel per client |
| Supabase Auth | ~30 anonymous sign-ins/hour/IP | Sessions persist; adjustable |
| GitHub Pages | 1 GB site, 100 GB bandwidth/month | Static SPA |
| GitHub Actions | Free minutes for public repos | Deploy + keep-alive only |

Related: [ARCHITECTURE.md](ARCHITECTURE.md) · [UX.md](UX.md) · [CHANGELOG.md](CHANGELOG.md)
