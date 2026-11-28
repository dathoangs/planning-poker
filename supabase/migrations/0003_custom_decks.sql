-- 0003_custom_decks.sql
-- Planning Poker — per-room custom card decks.
--
-- Run after 0001_schema.sql and 0002_functions.sql, or re-run this file after
-- editing it (it is idempotent). Every room now stores its own `deck`; rooms
-- created without one get the default Fibonacci deck.
--
-- Contents: deck column + checks, create_room(p_deck), get_room_state deck,
-- and cast_vote validation against the room deck.

-- ---------------------------------------------------------------------------
-- 1. Deck column and constraints
-- ---------------------------------------------------------------------------

alter table public.rooms
  add column if not exists deck text[] not null
  default array['0', '1', '2', '3', '5', '8', '13', '21', '34', '?']::text[];

-- Deck rules shared with the client: 2–12 cards, 1–6 visible characters each,
-- trimmed, no commas, unique case-insensitively.
create or replace function public.is_valid_deck(p_deck text[])
returns boolean
language plpgsql
immutable
set search_path = public
as $$
declare
  v_value text;
  v_seen text[] := '{}';
begin
  if p_deck is null or cardinality(p_deck) not between 2 and 12 then
    return false;
  end if;

  foreach v_value in array p_deck loop
    if v_value is null
      or char_length(v_value) not between 1 and 6
      or v_value <> btrim(v_value)
      or v_value ~ ','
      or v_value ~ '[[:cntrl:]]'
    then
      return false;
    end if;

    if lower(v_value) = any(v_seen) then
      return false;
    end if;

    v_seen := array_append(v_seen, lower(v_value));
  end loop;

  return true;
end;
$$;

alter table public.rooms drop constraint if exists rooms_deck_check;
alter table public.rooms
  add constraint rooms_deck_check check (public.is_valid_deck(deck));

-- Votes are validated against the room deck by cast_vote; the table only
-- enforces the shared value length.
alter table public.votes drop constraint if exists votes_value_check;
alter table public.votes drop constraint if exists votes_value_length;
alter table public.votes
  add constraint votes_value_length check (char_length(value) between 1 and 6);

-- ---------------------------------------------------------------------------
-- 2. create_room with a deck
-- ---------------------------------------------------------------------------
-- The parameter list changed, so replace the old two-argument function instead
-- of creating an overload.

drop function if exists public.create_room(text, text);

-- Creates a room plus its host participant. Rate limited to 10 rooms/hour/user;
-- opportunistically deletes rooms idle for more than 30 days.
create or replace function public.create_room(
  p_host_name text,
  p_room_name text default 'Planning Poker',
  p_deck text[] default null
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
  v_deck text[] := p_deck;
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

  if v_deck is null then
    v_deck := array['0', '1', '2', '3', '5', '8', '13', '21', '34', '?']::text[];
  end if;

  if not public.is_valid_deck(v_deck) then
    raise exception 'INVALID_DECK';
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
      insert into public.rooms (code, name, host_id, deck)
      values (v_code, v_room_name, v_uid, v_deck)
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

-- ---------------------------------------------------------------------------
-- 3. Snapshot includes the room deck
-- ---------------------------------------------------------------------------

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
      'createdAt', v_room.created_at,
      'deck', v_room.deck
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
-- 4. cast_vote validates against the room deck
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

  if not (v_value = any(v_room.deck)) then
    raise exception 'INVALID_VOTE';
  end if;

  insert into public.votes (room_id, participant_id, value)
  values (v_room.id, v_uid, v_value)
  on conflict (room_id, participant_id)
  do update set value = excluded.value, updated_at = now();

  update public.rooms set last_activity_at = now() where id = v_room.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Grants
-- ---------------------------------------------------------------------------

revoke all on function public.is_valid_deck(text[]) from public, anon, authenticated;

revoke all on function public.create_room(text, text, text[]) from public, anon;
grant execute on function public.create_room(text, text, text[]) to authenticated;

revoke all on function public.get_room_state(text) from public, anon;
grant execute on function public.get_room_state(text) to authenticated;

revoke all on function public.cast_vote(text, text) from public, anon;
grant execute on function public.cast_vote(text, text) to authenticated;

-- Pick up the new function signature/column in PostgREST without a project
-- restart (Supabase also reloads the schema on its own).
notify pgrst, 'reload schema';
