-- 0002_functions.sql
-- Planning Poker — schema part 2 of 2.
--
-- All room lifecycle and voting RPCs. Every function is SECURITY DEFINER with a
-- pinned search_path. Every mutation bumps rooms.last_activity_at so the single
-- `rooms` Realtime subscription is enough to trigger a snapshot refetch.
-- get_room_state is read-only (STABLE).
--
-- Run 0001_schema.sql first. Safe to re-run (CREATE OR REPLACE + grants).
-- Error codes are raised as plain messages and mapped by the client.

-- ---------------------------------------------------------------------------
-- 1. Code generation (internal)
-- ---------------------------------------------------------------------------

-- 6 characters from the 32-character alphabet; room codes are not secrets, so
-- random() is sufficient (no pgcrypto needed).
create or replace function public.generate_room_code()
returns text
language plpgsql
security definer
set search_path = public
volatile
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text := '';
  v_position integer;
begin
  for v_position in 1..6 loop
    v_code := v_code || substr(
      v_alphabet,
      1 + floor(random() * length(v_alphabet))::integer,
      1
    );
  end loop;

  return v_code;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Room lifecycle
-- ---------------------------------------------------------------------------

-- Creates a room plus its host participant. Rate limited to 10 rooms/hour/user;
-- opportunistically deletes rooms idle for more than 30 days.
create or replace function public.create_room(
  p_host_name text,
  p_room_name text default 'Planning Poker'
)
returns text
language plpgsql
security definer
set search_path = public
volatile
as $$
declare
  v_uid uuid := auth.uid();
  v_host_name text := btrim(coalesce(p_host_name, ''));
  v_room_name text := btrim(coalesce(p_room_name, ''));
  v_code text;
  v_room_id uuid;
  v_recent_rooms integer;
  v_attempt integer;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  if char_length(v_host_name) not between 1 and 40 then
    raise exception 'INVALID_NAME';
  end if;

  if v_room_name = '' then
    v_room_name := 'Planning Poker';
  end if;

  if char_length(v_room_name) > 60 then
    raise exception 'INVALID_ROOM_NAME';
  end if;

  select count(*)
  into v_recent_rooms
  from public.rooms r
  where r.host_id = v_uid
    and r.created_at > now() - interval '1 hour';

  if v_recent_rooms >= 10 then
    raise exception 'RATE_LIMITED';
  end if;

  delete from public.rooms
  where last_activity_at < now() - interval '30 days';

  for v_attempt in 1..10 loop
    v_code := public.generate_room_code();

    begin
      insert into public.rooms (code, name, host_id)
      values (v_code, v_room_name, v_uid)
      returning id into v_room_id;
    exception
      when unique_violation then
        v_room_id := null;
    end;

    exit when v_room_id is not null;
  end loop;

  if v_room_id is null then
    raise exception 'UNKNOWN';
  end if;

  insert into public.participants (room_id, id, name)
  values (v_room_id, v_uid, v_host_name);

  return v_code;
end;
$$;

-- Joins or rejoins a room. Names are unique per room, case-insensitively.
-- The first participant in an empty room becomes the host.
create or replace function public.join_room(p_code text, p_name text)
returns void
language plpgsql
security definer
set search_path = public
volatile
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_name text := btrim(coalesce(p_name, ''));
  v_room_id uuid;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  if v_code !~ '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception 'INVALID_CODE';
  end if;

  if char_length(v_name) not between 1 and 40 then
    raise exception 'INVALID_NAME';
  end if;

  select r.id into v_room_id from public.rooms r where r.code = v_code;
  if v_room_id is null then
    raise exception 'ROOM_NOT_FOUND';
  end if;

  begin
    if exists (
      select 1
      from public.participants p
      where p.room_id = v_room_id and p.id = v_uid
    ) then
      update public.participants
      set name = v_name, last_seen_at = now()
      where room_id = v_room_id and id = v_uid;
    else
      if not exists (
        select 1 from public.participants p where p.room_id = v_room_id
      ) then
        update public.rooms set host_id = v_uid where id = v_room_id;
      end if;

      insert into public.participants (room_id, id, name)
      values (v_room_id, v_uid, v_name);
    end if;
  exception
    when unique_violation then
      raise exception 'NAME_TAKEN';
  end;

  update public.rooms set last_activity_at = now() where id = v_room_id;
end;
$$;

-- Snapshot for the client. Read-only: never writes last_seen_at (heartbeat owns
-- that) to avoid a Realtime loop.
create or replace function public.get_room_state(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_room public.rooms%rowtype;
  v_me public.participants%rowtype;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  if v_code !~ '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception 'INVALID_CODE';
  end if;

  select * into v_room from public.rooms r where r.code = v_code;
  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;

  select * into v_me
  from public.participants p
  where p.room_id = v_room.id and p.id = v_uid;

  if not found then
    return jsonb_build_object(
      'joined', false,
      'room', jsonb_build_object(
        'code', v_room.code,
        'name', v_room.name
      ),
      'serverTime', now()
    );
  end if;

  return jsonb_build_object(
    'joined', true,
    'room', jsonb_build_object(
      'id', v_room.id,
      'code', v_room.code,
      'name', v_room.name,
      'revealed', v_room.revealed,
      'hostId', v_room.host_id,
      'canTakeHost', v_uid <> v_room.host_id and not exists (
        select 1
        from public.participants h
        where h.room_id = v_room.id
          and h.id = v_room.host_id
          and h.last_seen_at >= now() - interval '2 minutes'
      ),
      'createdAt', v_room.created_at
    ),
    'me', jsonb_build_object(
      'id', v_me.id,
      'name', v_me.name,
      'isHost', v_room.host_id = v_uid,
      'vote', (
        select v.value
        from public.votes v
        where v.room_id = v_room.id and v.participant_id = v_uid
      )
    ),
    'participants', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', p.id,
            'name', p.name,
            'isHost', p.id = v_room.host_id,
            'hasVoted', exists (
              select 1
              from public.votes v
              where v.room_id = p.room_id and v.participant_id = p.id
            ),
            'online', p.last_seen_at > now() - interval '90 seconds',
            'joinedAt', p.joined_at
          )
          order by (p.id = v_room.host_id) desc, p.joined_at asc, p.name asc, p.id asc
        ),
        '[]'::jsonb
      )
      from public.participants p
      where p.room_id = v_room.id
    ),
    'votes', case
      when v_room.revealed then coalesce(
        (
          select jsonb_object_agg(v.participant_id::text, v.value)
          from public.votes v
          where v.room_id = v_room.id
        ),
        '{}'::jsonb
      )
      else null
    end,
    'serverTime', now()
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Voting
-- ---------------------------------------------------------------------------

create or replace function public.cast_vote(p_code text, p_value text)
returns void
language plpgsql
security definer
set search_path = public
volatile
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_value text := btrim(coalesce(p_value, ''));
  v_room public.rooms%rowtype;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  if v_code !~ '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception 'INVALID_CODE';
  end if;

  select * into v_room from public.rooms r where r.code = v_code;
  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;

  if not exists (
    select 1
    from public.participants p
    where p.room_id = v_room.id and p.id = v_uid
  ) then
    raise exception 'NOT_JOINED';
  end if;

  if v_room.revealed then
    raise exception 'ROOM_REVEALED';
  end if;

  if v_value not in ('0', '1', '2', '3', '5', '8', '13', '21', '34', '?') then
    raise exception 'INVALID_VOTE';
  end if;

  insert into public.votes (room_id, participant_id, value)
  values (v_room.id, v_uid, v_value)
  on conflict (room_id, participant_id)
  do update set value = excluded.value, updated_at = now();

  update public.rooms set last_activity_at = now() where id = v_room.id;
end;
$$;

create or replace function public.clear_vote(p_code text)
returns void
language plpgsql
security definer
set search_path = public
volatile
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_room public.rooms%rowtype;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  if v_code !~ '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception 'INVALID_CODE';
  end if;

  select * into v_room from public.rooms r where r.code = v_code;
  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;

  if not exists (
    select 1
    from public.participants p
    where p.room_id = v_room.id and p.id = v_uid
  ) then
    raise exception 'NOT_JOINED';
  end if;

  if v_room.revealed then
    raise exception 'ROOM_REVEALED';
  end if;

  delete from public.votes
  where room_id = v_room.id and participant_id = v_uid;

  update public.rooms set last_activity_at = now() where id = v_room.id;
end;
$$;

create or replace function public.reveal_votes(p_code text)
returns void
language plpgsql
security definer
set search_path = public
volatile
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_room public.rooms%rowtype;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  if v_code !~ '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception 'INVALID_CODE';
  end if;

  select * into v_room from public.rooms r where r.code = v_code;
  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;

  if not exists (
    select 1
    from public.participants p
    where p.room_id = v_room.id and p.id = v_uid
  ) then
    raise exception 'NOT_JOINED';
  end if;

  if v_room.host_id <> v_uid then
    raise exception 'NOT_HOST';
  end if;

  update public.rooms
  set revealed = true, last_activity_at = now()
  where id = v_room.id;
end;
$$;

create or replace function public.new_round(p_code text)
returns void
language plpgsql
security definer
set search_path = public
volatile
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_room public.rooms%rowtype;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  if v_code !~ '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception 'INVALID_CODE';
  end if;

  select * into v_room from public.rooms r where r.code = v_code;
  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;

  if not exists (
    select 1
    from public.participants p
    where p.room_id = v_room.id and p.id = v_uid
  ) then
    raise exception 'NOT_JOINED';
  end if;

  if v_room.host_id <> v_uid then
    raise exception 'NOT_HOST';
  end if;

  delete from public.votes where room_id = v_room.id;

  update public.rooms
  set revealed = false, last_activity_at = now()
  where id = v_room.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Presence
-- ---------------------------------------------------------------------------

-- Leaves the room. If the host leaves, the earliest-joined participant becomes
-- host; an empty room keeps its host_id and is cleaned up later.
create or replace function public.leave_room(p_code text)
returns void
language plpgsql
security definer
set search_path = public
volatile
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_room public.rooms%rowtype;
  v_next_host uuid;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  if v_code !~ '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception 'INVALID_CODE';
  end if;

  select * into v_room from public.rooms r where r.code = v_code;
  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;

  if not exists (
    select 1
    from public.participants p
    where p.room_id = v_room.id and p.id = v_uid
  ) then
    raise exception 'NOT_JOINED';
  end if;

  delete from public.participants
  where room_id = v_room.id and id = v_uid;

  if v_room.host_id = v_uid then
    select p.id
    into v_next_host
    from public.participants p
    where p.room_id = v_room.id
    order by p.joined_at asc, p.name asc, p.id asc
    limit 1;

    if v_next_host is not null then
      update public.rooms set host_id = v_next_host where id = v_room.id;
    end if;
  end if;

  update public.rooms set last_activity_at = now() where id = v_room.id;
end;
$$;

-- Takes host when the current host has been offline for more than 2 minutes
-- (or is missing).
create or replace function public.take_host(p_code text)
returns void
language plpgsql
security definer
set search_path = public
volatile
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_room public.rooms%rowtype;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  if v_code !~ '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception 'INVALID_CODE';
  end if;

  select * into v_room from public.rooms r where r.code = v_code;
  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;

  if not exists (
    select 1
    from public.participants p
    where p.room_id = v_room.id and p.id = v_uid
  ) then
    raise exception 'NOT_JOINED';
  end if;

  if v_room.host_id = v_uid then
    return;
  end if;

  if exists (
    select 1
    from public.participants h
    where h.room_id = v_room.id
      and h.id = v_room.host_id
      and h.last_seen_at >= now() - interval '2 minutes'
  ) then
    raise exception 'HOST_ACTIVE';
  end if;

  update public.rooms
  set host_id = v_uid, last_activity_at = now()
  where id = v_room.id;
end;
$$;

create or replace function public.heartbeat(p_code text)
returns void
language plpgsql
security definer
set search_path = public
volatile
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_room public.rooms%rowtype;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED';
  end if;

  if v_code !~ '^[A-HJ-NP-Z2-9]{6}$' then
    raise exception 'INVALID_CODE';
  end if;

  select * into v_room from public.rooms r where r.code = v_code;
  if not found then
    raise exception 'ROOM_NOT_FOUND';
  end if;

  if not exists (
    select 1
    from public.participants p
    where p.room_id = v_room.id and p.id = v_uid
  ) then
    raise exception 'NOT_JOINED';
  end if;

  update public.participants
  set last_seen_at = now()
  where room_id = v_room.id and id = v_uid;

  update public.rooms set last_activity_at = now() where id = v_room.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Grants
-- ---------------------------------------------------------------------------
-- No EXECUTE for anon; generate_room_code is internal to create_room.

revoke all on function public.generate_room_code() from public;

revoke all on function public.create_room(text, text) from public, anon;
grant execute on function public.create_room(text, text) to authenticated;

revoke all on function public.join_room(text, text) from public, anon;
grant execute on function public.join_room(text, text) to authenticated;

revoke all on function public.get_room_state(text) from public, anon;
grant execute on function public.get_room_state(text) to authenticated;

revoke all on function public.cast_vote(text, text) from public, anon;
grant execute on function public.cast_vote(text, text) to authenticated;

revoke all on function public.clear_vote(text) from public, anon;
grant execute on function public.clear_vote(text) to authenticated;

revoke all on function public.reveal_votes(text) from public, anon;
grant execute on function public.reveal_votes(text) to authenticated;

revoke all on function public.new_round(text) from public, anon;
grant execute on function public.new_round(text) to authenticated;

revoke all on function public.leave_room(text) from public, anon;
grant execute on function public.leave_room(text) to authenticated;

revoke all on function public.take_host(text) from public, anon;
grant execute on function public.take_host(text) to authenticated;

revoke all on function public.heartbeat(text) from public, anon;
grant execute on function public.heartbeat(text) to authenticated;
