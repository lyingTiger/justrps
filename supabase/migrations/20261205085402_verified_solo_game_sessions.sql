
insert into public.game_configs (config_key, value, description, category)
select k, v, d, 'anticheat' from (values
  ('daily_coin_cap', 1000, '게임으로 하루(한국 시간 자정 기준)에 받을 수 있는 최대 코인'),
  ('min_answer_sec', 0.08, '한 번 누르는 데 걸리는 최소 시간(초). 더 빠르면 기록 거부'),
  ('flag_answer_sec', 0.2, '한 번 누르는 평균 시간이 이보다 빠르면 의심 기록으로 표시')
) as x(k, v, d)
where not exists (select 1 from public.game_configs g where g.config_key = x.k);

alter table public.profiles
  add column if not exists game_coin_date date,
  add column if not exists game_coin_today int not null default 0;

create or replace function public._grant_game_coins(p_uid uuid, p_amount int)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_cap int := public._cfg('daily_coin_cap', 1000)::int;
  v_used int;
  v_paid int;
begin
  select case when game_coin_date = v_today then game_coin_today else 0 end
    into v_used from public.profiles where id = p_uid for update;
  if not found then return 0; end if;
  v_paid := least(greatest(coalesce(p_amount, 0), 0), greatest(v_cap - v_used, 0));
  update public.profiles
     set coins = coins + v_paid, game_coin_today = v_used + v_paid, game_coin_date = v_today
   where id = p_uid;
  return v_paid;
end;
$$;
revoke execute on function public._grant_game_coins(uuid, int) from public, anon, authenticated;

create or replace function public.save_session_rewards(p_coins int, p_stop int, p_switch int, p_color int, p_heal int)
returns json language plpgsql security definer set search_path = '' as $$
declare r record; v_paid int;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  v_paid := public._grant_game_coins(auth.uid(), least(greatest(coalesce(p_coins, 0), 0), 1000));
  update public.profiles set
    item_stop   = item_stop   + least(greatest(coalesce(p_stop, 0), 0), 10),
    item_switch = item_switch + least(greatest(coalesce(p_switch, 0), 0), 10),
    item_color  = item_color  + least(greatest(coalesce(p_color, 0), 0), 10),
    item_heal   = item_heal   + least(greatest(coalesce(p_heal, 0), 0), 10)
  where id = auth.uid()
  returning coins, item_stop, item_switch, item_color, item_heal into r;
  return (to_jsonb(r) || jsonb_build_object('coins_paid', v_paid, 'capped', v_paid < greatest(coalesce(p_coins, 0), 0)))::json;
end;
$$;

create table if not exists public.game_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  mode text not null,
  seed text not null,
  diff_offset int not null,
  item_rate double precision not null,
  start_round int not null,
  start_time double precision not null,
  started_at timestamptz not null default now(),
  last_synced_at timestamptz,
  verified_round int,
  verified_time double precision,
  correct_count int not null default 0,
  answer_count int not null default 0,
  paid_coins int not null default 0,
  paid_items jsonb not null default '{"stop":0,"switch":0,"color":0,"heal":0}',
  finished boolean not null default false,
  flag text
);
create index if not exists game_sessions_user_idx on public.game_sessions (user_id, started_at desc);
create index if not exists game_sessions_flag_idx on public.game_sessions (flag) where flag is not null;
alter table public.game_sessions enable row level security;
create policy "Users can view own game sessions" on public.game_sessions for select to authenticated using (auth.uid() = user_id);
revoke insert, update, delete on public.game_sessions from anon, authenticated;

create or replace function public._seed_hash(p_seed text, p_key text)
returns int language sql immutable set search_path = '' as $$
  select get_byte(d, 0) * 256 + get_byte(d, 1)
  from (select sha256(convert_to(p_seed || ':' || p_key, 'UTF8')) as d) x
$$;

create or replace function public.start_game_session(p_mode text, p_start text default 'new')
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_mode text := p_mode;
  v_round int := 1;
  v_time double precision := 0;
  v_offset int;
  v_id uuid;
  v_seed text := replace(gen_random_uuid()::text, '-', '');
  rec record;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  if p_start = 'best' then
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

  v_offset := coalesce(nullif(public._cfg('multi_diff_offset', 2)::int, 0), 2);

  insert into public.game_sessions (user_id, mode, seed, diff_offset, item_rate, start_round, start_time)
  values (v_uid, v_mode, v_seed, v_offset, public._cfg('item_drop_rate', 0.02), v_round, round(v_time::numeric, 2)::double precision)
  returning id into v_id;

  return json_build_object('ok', true, 'id', v_id, 'seed', v_seed, 'mode', v_mode, 'diff_offset', v_offset,
    'item_rate', public._cfg('item_drop_rate', 0.02), 'start_round', v_round, 'start_time', round(v_time::numeric, 2));
end;
$$;

create or replace function public.sync_game_session(p_id uuid, p_events jsonb, p_action text default 'record')
returns json language plpgsql security definer set search_path = '' as $$
declare
  s record;
  ev jsonb;
  v_min double precision := public._cfg('min_answer_sec', 0.08);
  v_flag_sec double precision := public._cfg('flag_answer_sec', 0.2);
  v_max_mistakes int := public._cfg('result_continue_max', 3)::int + 1;
  v_expected int; v_prev_t double precision; v_prev_answers int := 0; v_first boolean := true;
  r int; t double precision; n int; i int; a int; h int; res text; need int;
  hands int[]; conds text[]; solved int; sat_win int; sat_draw int; sat_lose int; tot_win int; tot_draw int; tot_lose int;
  v_correct int := 0; v_answers int := 0; v_mistakes int := 0;
  v_wrong_round int; v_wrong_t double precision;
  v_last_r int; v_last_t double precision; v_last_complete boolean := false;
  v_items jsonb := '{"stop":0,"switch":0,"color":0,"heal":0}'; v_item text;
  v_elapsed double precision; v_fast boolean := false; v_reason text;
  v_new_record boolean := false; v_paid int := 0; v_coins_due int; v_capped boolean := false;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select * into s from public.game_sessions where id = p_id and user_id = auth.uid() for update;
  if not found then return json_build_object('ok', false, 'reason', 'no_session'); end if;
  if s.finished then return json_build_object('ok', false, 'reason', 'finished'); end if;
  if p_action not in ('record', 'save', 'finish') then raise exception 'unknown action %', p_action; end if;
  if jsonb_typeof(p_events) <> 'array' then raise exception 'events must be an array'; end if;

  v_expected := s.start_round; v_prev_t := s.start_time;

  <<replay>>
  for ev in select value from jsonb_array_elements(p_events) loop
    if v_last_r is not null and not v_last_complete then v_reason := 'incomplete_round'; exit replay; end if;
    r := (ev->>'r')::int; t := (ev->>'t')::double precision;
    if r is distinct from v_expected then v_reason := 'round_order'; exit replay; end if;
    if t is null then v_reason := 'no_time'; exit replay; end if;
    if v_first then
      if abs(t - s.start_time) > 0.05 then v_reason := 'start_time'; exit replay; end if;
    else
      if t - v_prev_t < v_prev_answers * v_min then v_reason := 'too_fast'; exit replay; end if;
      if t - v_prev_t < v_prev_answers * v_flag_sec then v_fast := true; end if;
    end if;

    n := r + s.diff_offset;
    hands := array[]::int[]; conds := array[]::text[];
    tot_win := 0; tot_draw := 0; tot_lose := 0;
    for i in 0..n-1 loop
      hands := hands || (public._seed_hash(s.seed, 'r' || r || 'h' || i) % 3);
      if s.mode in ('SHUFFLE MODE', 'EXPERT MODE') then
        conds := conds || (array['WIN','DRAW','LOSE'])[public._seed_hash(s.seed, 'r' || r || 'c' || i) % 3 + 1];
      else
        conds := conds || split_part(s.mode, ' ', 1);
      end if;
      if conds[i+1] = 'WIN' then tot_win := tot_win + 1; elsif conds[i+1] = 'DRAW' then tot_draw := tot_draw + 1; else tot_lose := tot_lose + 1; end if;
    end loop;

    solved := 0; sat_win := 0; sat_draw := 0; sat_lose := 0; v_prev_answers := 0;
    for a in select (x.value)::int from jsonb_array_elements_text(coalesce(ev->'a', '[]'::jsonb)) x loop
      if solved >= n then v_reason := 'extra_answers'; exit replay; end if;
      if a not in (0, 1, 2) then v_reason := 'bad_answer'; exit replay; end if;
      v_answers := v_answers + 1; v_prev_answers := v_prev_answers + 1;
      h := hands[solved + 1];
      res := case when a = h then 'DRAW' when a = (h + 1) % 3 then 'WIN' else 'LOSE' end;
      if s.mode = 'SHUFFLE MODE' then
        need := case res when 'WIN' then tot_win - sat_win when 'DRAW' then tot_draw - sat_draw else tot_lose - sat_lose end;
      else
        need := case when res = conds[solved + 1] then 1 else 0 end;
      end if;

      if need > 0 then
        v_correct := v_correct + 1; solved := solved + 1;
        if res = 'WIN' then sat_win := sat_win + 1; elsif res = 'DRAW' then sat_draw := sat_draw + 1; else sat_lose := sat_lose + 1; end if;
      else
        v_mistakes := v_mistakes + 1; v_wrong_round := r; v_wrong_t := t;
        if v_mistakes > v_max_mistakes then v_reason := 'too_many_mistakes'; exit replay; end if;
      end if;
    end loop;

    v_last_r := r; v_last_t := t; v_last_complete := (solved = n);
    if v_last_complete then
      if public._seed_hash(s.seed, 'r' || r || 'i') < s.item_rate * 65536 then
        v_item := (array['stop','switch','color','heal'])[public._seed_hash(s.seed, 'r' || r || 't') % 4 + 1];
        v_items := jsonb_set(v_items, array[v_item], to_jsonb((v_items->>v_item)::int + 1));
      end if;
      v_expected := r + 1;
    end if;
    v_prev_t := t; v_first := false;
  end loop;

  if v_reason is null then
    v_elapsed := extract(epoch from (now() - s.started_at));
    if coalesce(v_last_t, s.start_time) - s.start_time > v_elapsed + 5 then v_reason := 'time_over_real'; end if;
    if v_answers * v_min > v_elapsed + 1 then v_reason := 'too_fast_real'; end if;
    if s.started_at < now() - interval '6 hours' then v_reason := 'expired'; end if;
  end if;

  if v_reason is not null then
    update public.game_sessions set finished = true, flag = 'rejected:' || v_reason, last_synced_at = now() where id = s.id;
    return json_build_object('ok', false, 'reason', v_reason);
  end if;

  if v_wrong_round is not null then
    insert into public.mode_records as m (user_id, mode, best_round, best_time, updated_at)
    values (s.user_id, s.mode, v_wrong_round, round(v_wrong_t::numeric, 2)::double precision, now())
    on conflict (user_id, mode) do update
      set best_round = excluded.best_round, best_time = excluded.best_time, updated_at = now()
      where m.best_round < excluded.best_round
         or (m.best_round = excluded.best_round and m.best_time > excluded.best_time);
    v_new_record := found;
  end if;

  update public.game_sessions set
    verified_round = coalesce(v_wrong_round, v_last_r), verified_time = coalesce(v_wrong_t, v_last_t),
    correct_count = v_correct, answer_count = v_answers, last_synced_at = now(),
    flag = case when v_fast then 'fast' else flag end
  where id = s.id;

  if p_action = 'save' and v_last_r is not null then
    insert into public.game_saves (user_id, mode, round, entry_time, updated_at)
    values (s.user_id, s.mode, case when v_last_complete then v_last_r + 1 else v_last_r end, round(v_last_t::numeric, 2)::double precision, now())
    on conflict (user_id) do update
      set mode = excluded.mode, round = excluded.round, entry_time = excluded.entry_time, updated_at = now();
    update public.profiles set load_count = 0 where id = s.user_id;
  end if;

  if p_action = 'finish' then
    v_coins_due := v_correct - s.paid_coins;
    v_paid := public._grant_game_coins(s.user_id, v_coins_due);
    v_capped := v_paid < v_coins_due;
    update public.profiles set
      item_stop   = item_stop   + greatest((v_items->>'stop')::int   - (s.paid_items->>'stop')::int, 0),
      item_switch = item_switch + greatest((v_items->>'switch')::int - (s.paid_items->>'switch')::int, 0),
      item_color  = item_color  + greatest((v_items->>'color')::int  - (s.paid_items->>'color')::int, 0),
      item_heal   = item_heal   + greatest((v_items->>'heal')::int   - (s.paid_items->>'heal')::int, 0)
    where id = s.user_id;
    update public.game_sessions set finished = true, paid_coins = v_correct, paid_items = v_items where id = s.id;
    if v_answers > 0 then
      insert into public.game_logs (user_id, mode, reached_round, play_time)
      values (s.user_id, s.mode, coalesce(v_wrong_round, v_last_r), round(coalesce(v_wrong_t, v_last_t)::numeric, 2)::double precision);
    end if;
  end if;

  return json_build_object('ok', true, 'is_new_record', v_new_record, 'correct', v_correct, 'items', v_items,
    'coins_paid', v_paid, 'capped', v_capped, 'flag', case when v_fast then 'fast' else null end);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['public.start_game_session(text,text)', 'public.sync_game_session(uuid,jsonb,text)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke execute on function public._seed_hash(text, text) from public, anon, authenticated;
