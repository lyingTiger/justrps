create table if not exists public.room_passwords (
  room_id uuid primary key references public.rooms(id) on delete cascade,
  password text not null
);
alter table public.room_passwords enable row level security;
revoke all on public.room_passwords from anon, authenticated;

alter table public.rooms add column if not exists has_password boolean not null default false;
insert into public.room_passwords (room_id, password)
  select id, password from public.rooms where coalesce(password, '') <> ''
  on conflict (room_id) do update set password = excluded.password;
update public.rooms set has_password = true, password = null where coalesce(password, '') <> '';

create or replace function public.create_room(p_name text, p_password text, p_max_players int, p_mode text, p_is_item_mode boolean)
returns json language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_id uuid; v_name text := btrim(coalesce(p_name, ''));
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if v_name = '' or length(v_name) > 30 then return json_build_object('ok', false, 'reason', 'bad_name'); end if;
  if p_max_players not between 2 and 4 then return json_build_object('ok', false, 'reason', 'bad_max_players'); end if;
  if p_mode not in ('WIN MODE', 'DRAW MODE', 'LOSE MODE', 'SHUFFLE MODE', 'EXPERT MODE') then
    return json_build_object('ok', false, 'reason', 'bad_mode');
  end if;
  delete from public.room_participants where user_id = v_uid;
  insert into public.rooms (name, max_players, current_players, mode, is_item_mode, creator_id, status, seed, has_password)
  values (v_name, p_max_players, 1, p_mode, coalesce(p_is_item_mode, false), v_uid, 'waiting', floor(random() * 1000000),
          coalesce(p_password, '') <> '')
  returning id into v_id;
  if coalesce(p_password, '') <> '' then
    insert into public.room_passwords (room_id, password) values (v_id, p_password);
  end if;
  insert into public.room_participants (room_id, user_id) values (v_id, v_uid);
  return json_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.join_room(p_room_id uuid, p_password text default null)
returns json language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_room record; v_pw text; v_count int;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select * into v_room from public.rooms where id = p_room_id for update;
  if not found then return json_build_object('ok', false, 'reason', 'no_room'); end if;
  if exists (select 1 from public.room_participants where room_id = p_room_id and user_id = v_uid) then
    return json_build_object('ok', true);
  end if;
  if exists (select 1 from public.room_bans where room_id = p_room_id and user_id = v_uid) then
    return json_build_object('ok', false, 'reason', 'banned');
  end if;
  select count(*) into v_count from public.room_participants where room_id = p_room_id;
  if v_count >= v_room.max_players then return json_build_object('ok', false, 'reason', 'full'); end if;
  select password into v_pw from public.room_passwords where room_id = p_room_id;
  if v_pw is not null and v_pw is distinct from p_password then
    return json_build_object('ok', false, 'reason', 'wrong_password');
  end if;
  delete from public.room_participants where user_id = v_uid;
  insert into public.room_participants (room_id, user_id) values (p_room_id, v_uid);
  return json_build_object('ok', true);
end $$;

create or replace function public.record_round_clear(p_room_id uuid, p_round int, p_time double precision)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not exists (select 1 from public.room_participants where room_id = p_room_id and user_id = auth.uid()) then
    return false;
  end if;
  update public.rooms
    set round_clear_times = coalesce(round_clear_times, '{}'::jsonb) || jsonb_build_object(p_round::text, p_time),
        first_cleared_at = p_time, first_cleared_round = p_round
  where id = p_room_id and not (coalesce(round_clear_times, '{}'::jsonb) ? p_round::text);
  return found;
end $$;

create or replace function public.kick_player(p_room_id uuid, p_user_id uuid)
returns json language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not exists (select 1 from public.rooms where id = p_room_id and creator_id = auth.uid()) then
    return json_build_object('ok', false, 'reason', 'not_host');
  end if;
  if p_user_id = auth.uid() then return json_build_object('ok', false, 'reason', 'self'); end if;
  insert into public.room_bans (room_id, user_id)
    select p_room_id, p_user_id where not exists (select 1 from public.room_bans where room_id = p_room_id and user_id = p_user_id);
  delete from public.room_participants where room_id = p_room_id and user_id = p_user_id;
  return json_build_object('ok', true);
end $$;

revoke execute on function public.create_room(text, text, int, text, boolean) from public, anon;
revoke execute on function public.join_room(uuid, text) from public, anon;
revoke execute on function public.record_round_clear(uuid, int, double precision) from public, anon;
revoke execute on function public.kick_player(uuid, uuid) from public, anon;
grant execute on function public.create_room(text, text, int, text, boolean) to authenticated;
grant execute on function public.join_room(uuid, text) to authenticated;
grant execute on function public.record_round_clear(uuid, int, double precision) to authenticated;
grant execute on function public.kick_player(uuid, uuid) to authenticated;

drop policy if exists "Allow authenticated users to insert rooms" on public.rooms;
drop policy if exists "Authenticated users can create rooms" on public.rooms;
drop policy if exists "Enable insert for authenticated users" on public.rooms;
drop policy if exists "Enable delete for users" on public.rooms;
drop policy if exists "Enable update for users" on public.rooms;
drop policy if exists "Allow authenticated users to update rooms" on public.rooms;
drop policy if exists "Host can update their own room" on public.rooms;
create policy "Host can update their own room" on public.rooms for update to authenticated
  using (auth.uid() = creator_id) with check (auth.uid() = creator_id);
revoke insert, update, delete on public.rooms from anon, authenticated;
grant update (status, round_clear_times, first_cleared_at, first_cleared_round) on public.rooms to authenticated;

drop policy if exists "Authenticated users can join rooms" on public.room_participants;
drop policy if exists "Enable insert for participants" on public.room_participants;
drop policy if exists "Allow delete for self or host" on public.room_participants;
revoke insert on public.room_participants from anon, authenticated;
