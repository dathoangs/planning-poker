# Changelog

## 2026-12-06

### Added

- Per-room card decks: Fibonacci (default), T-shirt sizes, powers of 2, and a custom comma-separated deck (2–12 unique values, 1–6 characters).
- Deck selection on the home create form; the room snapshot exposes `room.deck`.
- Deck-aware voting, keyboard mapping, distribution order, and results: numeric averages only for numeric cards; non-numeric decks still report consensus.
- `0003_custom_decks.sql`: `rooms.deck`, `is_valid_deck`, and updated `create_room`, `get_room_state`, and `cast_vote`.
- Room UI redesign: full-height shell, single table, perimeter seat ring, bottom deck, and inline results.

### Changed

- Applied 0003 to the live Supabase project and verified a custom-deck room in a rolled-back transaction.
- Granted `SELECT` on `rooms` to `anon` for keep-alive; revoked default `TRUNCATE`/`REFERENCES`/`TRIGGER` grants from `anon` and `authenticated`.
- Simplified the documentation set to README, SETUP, ARCHITECTURE, UX, and this changelog.

### Fixed

- All-`?` rounds now consistently report `No numeric votes` instead of `Consensus!`.
- The leave dialog only promises a host handoff when another participant is present.
- The full-stage seat ring no longer blocks the Reveal button; the room stage uses a stable scrollbar gutter.

## 2026-11-30

- Completed the MVP: create/join, hidden voting, reveal, new round, host takeover/handoff, presence, realtime sync, demo mode, Supabase RLS/RPCs, GitHub Pages deploy, and keep-alive workflow.
- Added responsive/accessibility polish, keyboard shortcuts, two-context browser tests, and 375/768/1440 screenshots.

## 2026-11-29

- Initial implementation: Vite + React + TypeScript + Tailwind, HashRouter, shadcn/ui theme, backend contract, LocalBackend, SupabaseBackend, SQL migrations, and test suite.
