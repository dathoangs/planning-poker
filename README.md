# Planning Poker

A tiny, no-login planning poker room for your team. Share a link, pick your cards, and get to a number — no accounts required.

Designed for to be free and run entirely on free tiers: **GitHub Pages** (static hosting) + **Supabase Free** (Postgres, anonymous Auth, Realtime).

Full vibe with ZCode and Deepseek V4.1 flash to see how far AI coding has come.

> **Status:** MVP and room UI redesign complete, including per-room custom decks. See the [Changelog](docs/CHANGELOG.md).

## Live demo

Take a look at project desc for the link

## Features

- Create a room or join with a 6-character code
- Per-room card deck: Fibonacci (default), T-shirt sizes, powers of 2, or custom values
- Hidden votes until the host reveals
- Results with average, consensus, and distribution
- New round and host hand-off/takeover when the host goes away
- Realtime sync across browsers and devices
- Demo mode: runs in one browser without Supabase
- Keyboard shortcuts, responsive layout, accessible controls

Out of scope for the MVP: story backlog, observer mode, timer, session history, changing a room's deck after creation, email login.

## Tech stack

React 19 · TypeScript 7 · Vite 8 · Tailwind CSS 4 · shadcn/ui · Supabase · GitHub Pages

## Environment

Primary development environment: **Ubuntu (Linux) with Bash**. macOS uses the same commands. Windows is supported only as a legacy environment via Git Bash or WSL2. Node.js ≥ 22 and npm ≥ 10 are required.

## Quick start (demo mode)

```bash
npm install
npm run dev
```

Open `http://localhost:5173`. Without Supabase environment variables the app runs in **demo mode**: rooms are stored in the current browser only, and the UI shows “Demo mode — rooms are stored in this browser. Configure Supabase to sync across devices.”

## Supabase setup (multi-device)

1. Create a project on the **Supabase Free** plan.
2. Enable **Authentication → Providers → Anonymous sign-ins**.
3. Run `supabase/migrations/0001_schema.sql`, `0002_functions.sql`, then `0003_custom_decks.sql` in the SQL Editor.
4. Create `.env.local` from [`.env.example`](.env.example):

   ```dotenv
   VITE_SUPABASE_URL=https://<project-ref>.supabase.co
   VITE_SUPABASE_ANON_KEY=<anon-public-key>
   ```

5. Restart `npm run dev`. The demo badge disappears and rooms sync across browsers.

The full walkthrough, schema checks, two-user smoke test, and troubleshooting are in [`docs/SETUP.md`](docs/SETUP.md).

## Deploy to GitHub Pages

1. Create a GitHub repository and push `main`.
2. **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. **Settings → Secrets and variables → Actions**: add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. Push to `main`, or run the **Deploy to GitHub Pages** workflow manually.

The workflow (`.github/workflows/deploy.yml`) runs `npm ci`, builds with the secrets, and deploys `dist`. The app uses `base: "./"` and HashRouter, so the repository name does not matter and no `404.html` is needed. Deep links look like:

```text
https://<your-account>.github.io/planning-poker/#/room/ABC234
```

Step-by-step instructions are in [`docs/SETUP.md`](docs/SETUP.md).

## Keep-alive

Supabase Free pauses a project after 7 days of inactivity. `.github/workflows/keepalive.yml` calls `GET /rest/v1/rooms?select=id&limit=1` every 2 days with the anon key. `anon` has `SELECT` on `rooms` only; RLS has no anon policy, so the ping returns zero rows but still counts as activity.

- GitHub disables scheduled workflows after 60 days of repository inactivity. Make a commit, run the workflow manually, or use an external scheduler such as cron-job.org.
- Supabase is deprecating legacy `anon` JWT keys (disablement starts in early 2027). When migrating, use a publishable `sb_publishable_…` key as `VITE_SUPABASE_ANON_KEY`; RLS policies and RPC grants do not change.

## Scripts

```bash
npm run dev        # start Vite
npm run build      # TypeScript build + production bundle
npm run preview    # preview the production build
npm run typecheck  # TypeScript project build
npm test           # Vitest
npm run test:watch # Vitest watch mode
```

## Documentation

- [Setup Guide](docs/SETUP.md) — local setup, Supabase, deployment, troubleshooting.
- [Architecture](docs/ARCHITECTURE.md) — data model, backend contract, RPCs, RLS, Realtime.
- [UX](docs/UX.md) — routes, layout, states, English copy, accessibility.
- [Changelog](docs/CHANGELOG.md) — notable changes.

## Limitations

- Demo mode is single-browser only; it does not sync across devices.
- A room's deck is fixed when the room is created; start a new room to change it.
- No accounts, session history, or story backlog.
- Supabase Free pauses after 7 days of inactivity; the keep-alive workflow mitigates this but is not guaranteed.
- GitHub Pages is free for public repositories and is not intended for commercial SaaS.
- Anonymous sign-in is rate-limited (about 30 requests/hour/IP by default).
- Room codes are short invitation codes, not secrets.

## Security notes

- The Supabase anon key is public by design; **RLS is the security boundary**.
- `anon` has only `SELECT` on `rooms`, used solely for the keep-alive ping; there is no anon RLS policy, so it reads zero rows. Migrations also revoke Supabase's default `TRUNCATE`/`REFERENCES`/`TRIGGER` table grants.
- The service role key must never be used in the client or committed.
- All mutations go through `security definer` RPCs that validate `auth.uid()` and room membership.
- Realtime subscribes only to the `rooms` table as an invalidation signal; the client always refetches a filtered snapshot. Votes are never broadcast through Realtime.
- `.env` and `.env.local` are ignored; only `.env.example` is committed.

## License

Will include later
