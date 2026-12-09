create or replace function public.send_friend_request(p_code text)
returns json
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_uid uuid := auth.uid();
  v_target uuid;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_sent_today int;
  v_daily_limit int := public._cfg('friend_request_daily_limit', 20)::int;
  v_fail_limit int := public._cfg('friend_code_fail_limit', 10)::int;
  v_recent_fails int;
  v_code text := upper(trim(p_code));
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if v_code = '' then return json_build_object('ok', false, 'reason', 'empty'); end if;

  select count(*) into v_recent_fails from public.friend_code_attempts
   where user_id = v_uid and attempted_at > now() - interval '1 hour';
  if v_recent_fails >= v_fail_limit then
    return json_build_object('ok', false, 'reason', 'too_many_fails');
  end if;

  select id into v_target from public.profiles where referral_code = v_code;
  if v_target is null then
    insert into public.friend_code_attempts (user_id) values (v_uid);
    return json_build_object('ok', false, 'reason', 'not_found');
  end if;
  if v_target = v_uid then
    return json_build_object('ok', false, 'reason', 'self');
  end if;

  if exists (
    select 1 from public.friendships
    where (requester_id = v_uid and addressee_id = v_target)
       or (requester_id = v_target and addressee_id = v_uid)
  ) then
    return json_build_object('ok', false, 'reason', 'already_exists');
  end if;

  select count(*) into v_sent_today from public.friendships
   where requester_id = v_uid and (created_at at time zone 'Asia/Seoul')::date = v_today;
  if v_sent_today >= v_daily_limit then
    return json_build_object('ok', false, 'reason', 'daily_limit');
  end if;

  insert into public.friendships (requester_id, addressee_id, status)
  values (v_uid, v_target, 'pending');

  return json_build_object('ok', true);
end;
$$;
revoke all on function public.send_friend_request(text) from public, anon;
grant execute on function public.send_friend_request(text) to authenticated;

create or replace function public.accept_friend_request(p_requester_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path to ''
as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  update public.friendships
     set status = 'accepted', responded_at = now()
   where requester_id = p_requester_user_id
     and addressee_id = auth.uid()
     and status = 'pending';
  return found;
end;
$$;
revoke all on function public.accept_friend_request(uuid) from public, anon;
grant execute on function public.accept_friend_request(uuid) to authenticated;

create or replace function public.remove_friend(p_friend_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path to ''
as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  delete from public.friendships
   where (requester_id = auth.uid() and addressee_id = p_friend_user_id)
      or (requester_id = p_friend_user_id and addressee_id = auth.uid());
  return found;
end;
$$;
revoke all on function public.remove_friend(uuid) from public, anon;
grant execute on function public.remove_friend(uuid) to authenticated;

create or replace function public.get_friend_group_ranking(p_mode text)
returns table(user_id uuid, display_name text, best_round int, best_time double precision, is_me boolean)
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if p_mode not in ('WIN MODE','DRAW MODE','LOSE MODE','SHUFFLE MODE','EXPERT MODE') then
    raise exception 'unknown mode %', p_mode;
  end if;

  return query
  select m.user_id, p.display_name, m.best_round, m.best_time, (m.user_id = v_uid)
  from public.mode_records m
  join public.profiles p on p.id = m.user_id
  where m.mode = p_mode
    and coalesce(m.flag, '') <> 'fast'
    and (
      m.user_id = v_uid
      or exists (
        select 1 from public.friendships f
        where f.status = 'accepted'
          and ((f.requester_id = v_uid and f.addressee_id = m.user_id)
            or (f.addressee_id = v_uid and f.requester_id = m.user_id))
      )
    )
  order by m.best_round desc, m.best_time asc;
end;
$$;
revoke all on function public.get_friend_group_ranking(text) from public, anon;
grant execute on function public.get_friend_group_ranking(text) to authenticated;

create or replace function public.sync_game_session(p_id uuid, p_events jsonb, p_action text DEFAULT 'record'::text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if p_action = 'save' and s.room_id is not null then return json_build_object('ok', false, 'reason', 'multi_no_save'); end if;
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
      if s.room_id is not null and v_mistakes > 0 then v_reason := 'after_game_over'; exit replay; end if;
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

  if v_wrong_round is not null and s.room_id is null then
    insert into public.mode_records as m (user_id, mode, best_round, best_time, flag, updated_at)
    values (s.user_id, s.mode, v_wrong_round, round(v_wrong_t::numeric, 2)::double precision,
            case when v_fast then 'fast' else null end, now())
    on conflict (user_id, mode) do update
      set best_round = excluded.best_round, best_time = excluded.best_time, flag = excluded.flag, updated_at = now()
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
    if v_answers > 0 and s.room_id is null then
      insert into public.game_logs (user_id, mode, reached_round, play_time)
      values (s.user_id, s.mode, coalesce(v_wrong_round, v_last_r), round(coalesce(v_wrong_t, v_last_t)::numeric, 2)::double precision);
    end if;
  end if;

  return json_build_object('ok', true, 'is_new_record', v_new_record, 'correct', v_correct, 'items', v_items,
    'coins_paid', v_paid, 'capped', v_capped, 'flag', case when v_fast then 'fast' else null end);
end;
$function$;
