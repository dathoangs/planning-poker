-- 0001_schema.sql
-- Planning Poker — schema part 1 of 2.
--
-- Contents: tables, constraints, indexes, Realtime publication, RLS helpers,
-- SELECT-only policies, and grants. RPCs live in 0002_functions.sql (T15) and
-- must be run after this file.
--
-- Safe to re-run: tables/indexes use IF NOT EXISTS, policies are dropped before
-- they are recreated, and the publication block is guarded.

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------

-- One room = one estimation round. host_id has no FK (rooms <-> participants
-- would be a cycle); RPCs keep it valid.
create table if not exists public.rooms (
  id uuid not null default gen_random_uuid(),
  code text not null,
  name text not null default 'Planning Poker',
  host_id uuid not null,
  revealed boolean not null default false,
  created_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now(),
  constraint rooms_pkey primary key (id),
  constraint rooms_code_key unique (code),
  constraint rooms_code_format check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  constraint rooms_name_length check (char_length(name) between 1 and 60)
);

-- Anonymous identity scoped to a room. Names are unique per room,
-- case-insensitively (see participants_room_name_unique).
create table if not exists public.participants (
  room_id uuid not null,
  id uuid not null default auth.uid(),
  name text not null,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  constraint participants_pkey primary key (room_id, id),
  constraint participants_room_fk foreign key (room_id)
    references public.rooms (id) on delete cascade,
  constraint participants_name_length check (char_length(name) between 1 and 40)
);

create unique index if not exists participants_room_name_unique
  on public.participants (room_id, lower(name));

-- At most one vote per participant per room.
create table if not exists public.votes (
  room_id uuid not null,
  participant_id uuid not null,
  value text not null,
  updated_at timestamptz not null default now(),
  constraint votes_pkey primary key (room_id, participant_id),
  constraint votes_value_check
    check (value in ('0', '1', '2', '3', '5', '8', '13', '21', '34', '?')),
  constraint votes_participant_fk foreign key (room_id, participant_id)
    references public.participants (room_id, id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- 2. Realtime
-- ---------------------------------------------------------------------------
-- Only `rooms` is published. Every mutation bumps rooms.last_activity_at, so a
-- single rooms event is enough to refetch the snapshot. This also avoids
-- vote/vote-delete payloads (Postgres Changes does not apply RLS to DELETE).
-- Replica identity stays 'd' (default) for all tables.

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'rooms'
  ) then
    alter publication supabase_realtime add table public.rooms;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. RLS helpers
-- ---------------------------------------------------------------------------
-- SECURITY DEFINER so the policies below do not recurse into the RLS-protected
-- tables. Both are read-only and therefore STABLE.

create or replace function public.is_room_member(p_room_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.participants p
    where p.room_id = p_room_id and p.id = auth.uid()
  );
$$;

create or replace function public.is_room_revealed(p_room_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select coalesce(
    (select r.revealed from public.rooms r where r.id = p_room_id),
    false
  );
$$;

-- ---------------------------------------------------------------------------
-- 4. Policies
-- ---------------------------------------------------------------------------
-- SELECT only: every write goes through the security definer RPCs (T15).

alter table public.rooms enable row level security;
alter table public.participants enable row level security;
alter table public.votes enable row level security;

drop policy if exists rooms_select_members on public.rooms;
create policy rooms_select_members on public.rooms
  for select to authenticated
  using (public.is_room_member(id));

drop policy if exists participants_select_members on public.participants;
create policy participants_select_members on public.participants
  for select to authenticated
  using (public.is_room_member(room_id));

drop policy if exists votes_select_own_or_revealed on public.votes;
create policy votes_select_own_or_revealed on public.votes
  for select to authenticated
  using (
    public.is_room_member(room_id)
    and (
      participant_id = auth.uid()
      or public.is_room_revealed(room_id)
    )
  );

-- ---------------------------------------------------------------------------
-- 5. Grants
-- ---------------------------------------------------------------------------
-- No table privileges for anon except SELECT on rooms, and only SELECT for
-- authenticated (no EXECUTE for anon). `revoke all` also removes the default
-- TRUNCATE/REFERENCES/TRIGGER grants Supabase adds to new tables.
-- The anon SELECT exists only for the keep-alive REST ping. RLS has no anon
-- policy, so the request is authorized but returns zero rows; do not add one.

revoke all on public.rooms, public.participants, public.votes
  from anon, authenticated;
grant select on public.rooms to anon;
grant select on public.rooms, public.participants, public.votes to authenticated;

revoke all on function public.is_room_member(uuid) from public;
revoke all on function public.is_room_revealed(uuid) from public;
grant execute on function public.is_room_member(uuid) to authenticated;
grant execute on function public.is_room_revealed(uuid) to authenticated;
