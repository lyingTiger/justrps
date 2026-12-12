create table if not exists public.room_games (
  room_id uuid primary key references public.rooms(id) on delete cascade,
  seed text not null,
  started_at timestamptz not null default now()
);
alter table public.room_games enable row level security;
revoke all on public.room_games from anon, authenticated;

alter table public.game_sessions add column if not exists room_id uuid;

create or replace function public.start_multi_game(p_room_id uuid)
returns json language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_room record;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select * into v_room from public.rooms where id = p_room_id for update;
  if not found then return json_build_object('ok', false, 'reason', 'no_room'); end if;
  if v_room.creator_id is distinct from v_uid then return json_build_object('ok', false, 'reason', 'not_host'); end if;

  insert into public.room_games (room_id, seed, started_at)
  values (p_room_id, replace(gen_random_uuid()::text, '-', ''), now())
  on conflict (room_id) do update set seed = excluded.seed, started_at = excluded.started_at;

  update public.rooms set status = 'playing', round_clear_times = '{}'::jsonb, first_cleared_at = null,
    first_cleared_round = null, seed = floor(random() * 1000000)
  where id = p_room_id;
  return json_build_object('ok', true);
end $$;
revoke execute on function public.start_multi_game(uuid) from public, anon;
grant execute on function public.start_multi_game(uuid) to authenticated;

drop function if exists public.start_game_session(text, text);
create or replace function public.start_game_session(p_mode text, p_start text default 'new', p_room_id uuid default null)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_mode text := p_mode;
  v_round int := 1;
  v_time double precision := 0;
  v_offset int;
  v_id uuid;
  v_seed text := replace(gen_random_uuid()::text, '-', '');
  v_room_id uuid;
  rec record;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  v_offset := coalesce(nullif(public._cfg('multi_diff_offset', 2)::int, 0), 2);

  if p_start = 'multi' then
    select g.seed, g.started_at, coalesce(r.mode, 'WIN MODE') as mode into rec
      from public.room_games g join public.rooms r on r.id = g.room_id where g.room_id = p_room_id;
    if not found then return json_build_object('ok', false, 'reason', 'no_game'); end if;
    if rec.started_at < now() - interval '6 hours' then return json_build_object('ok', false, 'reason', 'expired'); end if;
    if not exists (select 1 from public.room_participants where room_id = p_room_id and user_id = v_uid) then
      return json_build_object('ok', false, 'reason', 'not_participant');
    end if;
    v_mode := rec.mode; v_seed := rec.seed; v_room_id := p_room_id;

    select * into rec from public.game_sessions
      where user_id = v_uid and room_id = p_room_id and seed = v_seed order by started_at limit 1;
    if found then
      if rec.finished then return json_build_object('ok', false, 'reason', 'already_played'); end if;
      return json_build_object('ok', true, 'id', rec.id, 'seed', rec.seed, 'mode', rec.mode, 'diff_offset', rec.diff_offset,
        'item_rate', rec.item_rate, 'start_round', 1, 'start_time', 0);
    end if;
  elsif p_start = 'best' then
    select best_round, best_time into rec from public.mode_records where user_id = v_uid and mode = v_mode;
    if found and rec.best_round > 1 then v_round := rec.best_round; v_time := coalesce(rec.best_time, 0); end if;
  elsif p_start = 'load' then
    select mode, round, entry_time into rec from public.game_saves where user_id = v_uid;
    if not found then return json_build_object('ok', false, 'reason', 'no_save'); end if;
    v_mode := rec.mode; v_round := greatest(rec.round, 1); v_time := greatest(coalesce(rec.entry_time, 0), 0);
  elsif p_start <> 'new' then
    raise exception 'unknown start %', p_start;
  end if;
  if v_round = 1 then v_time := 0; end if;

  if v_mode not in ('WIN MODE', 'DRAW MODE', 'LOSE MODE', 'SHUFFLE MODE', 'EXPERT MODE') then
    raise exception 'unknown mode %', v_mode;
  end if;

  insert into public.game_sessions (user_id, mode, seed, diff_offset, item_rate, start_round, start_time, room_id)
  values (v_uid, v_mode, v_seed, v_offset, public._cfg('item_drop_rate', 0.02), v_round, round(v_time::numeric, 2)::double precision, v_room_id)
  returning id into v_id;

  return json_build_object('ok', true, 'id', v_id, 'seed', v_seed, 'mode', v_mode, 'diff_offset', v_offset,
    'item_rate', public._cfg('item_drop_rate', 0.02), 'start_round', v_round, 'start_time', round(v_time::numeric, 2));
end $$;
revoke execute on function public.start_game_session(text, text, uuid) from public, anon;
grant execute on function public.start_game_session(text, text, uuid) to authenticated;

do $do$
declare d text := pg_get_functiondef('public.sync_game_session'::regproc); n text;
begin
  n := d;
  if position($a$      if solved >= n then v_reason := 'extra_answers'; exit replay; end if;$a$ in n) = 0
     or position($a$  if p_action not in ('record', 'save', 'finish') then raise exception 'unknown action %', p_action; end if;$a$ in n) = 0
     or position($a$  if v_wrong_round is not null then$a$ in n) = 0
     or position($a$    if v_answers > 0 then$a$ in n) = 0 then
    raise exception 'patch target missing';
  end if;
  n := replace(n,
    $a$      if solved >= n then v_reason := 'extra_answers'; exit replay; end if;$a$,
    $a$      if solved >= n then v_reason := 'extra_answers'; exit replay; end if;
      if s.room_id is not null and v_mistakes > 0 then v_reason := 'after_game_over'; exit replay; end if;$a$);
  n := replace(n,
    $a$  if p_action not in ('record', 'save', 'finish') then raise exception 'unknown action %', p_action; end if;$a$,
    $a$  if p_action not in ('record', 'save', 'finish') then raise exception 'unknown action %', p_action; end if;
  if p_action = 'save' and s.room_id is not null then return json_build_object('ok', false, 'reason', 'multi_no_save'); end if;$a$);
  n := replace(n, $a$  if v_wrong_round is not null then$a$, $a$  if v_wrong_round is not null and s.room_id is null then$a$);
  n := replace(n, $a$    if v_answers > 0 then$a$, $a$    if v_answers > 0 and s.room_id is null then$a$);
  execute n;
end $do$;
