
-- 원격 설정값 읽기 (내부용)
create or replace function public._cfg(p_key text, p_default numeric)
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce((select nullif(value::text,'')::numeric from public.game_configs where config_key = p_key limit 1), p_default)
$$;
revoke execute on function public._cfg(text, numeric) from public, anon, authenticated;

-- 가입 시 프로필 생성 + 가입 선물
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare n int := public._cfg('init_signup_item_count', 3)::int;
begin
  insert into public.profiles (id, display_name, coins, item_stop, item_switch, item_color, item_heal)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'display_name', 'Player'), 15),
    public._cfg('init_signup_coins', 300)::int, n, n, n, n
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- 프로필이 없을 때 생성 (트리거가 실패했던 예전 계정용)
create or replace function public.ensure_profile()
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_meta jsonb;
  n int := public._cfg('init_signup_item_count', 3)::int;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  select raw_user_meta_data into v_meta from auth.users where id = v_uid;
  insert into public.profiles (id, display_name, coins, item_stop, item_switch, item_color, item_heal)
  values (v_uid, left(coalesce(v_meta->>'full_name', v_meta->>'display_name', 'Player'), 15),
          public._cfg('init_signup_coins', 300)::int, n, n, n, n)
  on conflict (id) do nothing;
  return found;
end;
$$;

-- 일일 접속 보상 (UTC 날짜 기준 하루 1번)
create or replace function public.claim_daily_gift()
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_today text := to_char((now() at time zone 'utc')::date, 'YYYY-MM-DD');
  n int := public._cfg('daily_gift_item_count', 1)::int;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  update public.profiles
     set item_stop = item_stop + n, item_switch = item_switch + n, item_color = item_color + n,
         last_login_date = v_today
   where id = auth.uid() and last_login_date is distinct from v_today;
  return found;
end;
$$;

-- 게임에서 얻은 코인·아이템 저장 (한 번에 저장할 수 있는 양 제한)
create or replace function public.save_session_rewards(p_coins int, p_stop int, p_switch int, p_color int, p_heal int)
returns json language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  update public.profiles set
    coins       = coins       + least(greatest(coalesce(p_coins, 0), 0), 1000),
    item_stop   = item_stop   + least(greatest(coalesce(p_stop, 0), 0), 10),
    item_switch = item_switch + least(greatest(coalesce(p_switch, 0), 0), 10),
    item_color  = item_color  + least(greatest(coalesce(p_color, 0), 0), 10),
    item_heal   = item_heal   + least(greatest(coalesce(p_heal, 0), 0), 10)
  where id = auth.uid()
  returning coins, item_stop, item_switch, item_color, item_heal into r;
  return row_to_json(r);
end;
$$;

-- 코인 사용: continue(이어하기), play_from_best(최고 기록부터), load_save(저장 불러오기)
create or replace function public.spend_coins(p_reason text)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_cost int;
  v_load int;
  v_coins int;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select load_count, coins into v_load, v_coins from public.profiles where id = auth.uid() for update;
  if not found then return json_build_object('ok', false, 'reason', 'no_profile'); end if;

  if p_reason = 'continue' then
    v_cost := public._cfg('result_continue_cost', 50)::int;
  elsif p_reason = 'play_from_best' then
    v_cost := 100;
  elsif p_reason = 'load_save' then
    v_cost := coalesce(v_load, 0) * public._cfg('load_save_cost_unit', 100)::int;
  else
    raise exception 'unknown reason %', p_reason;
  end if;

  if v_coins < v_cost then
    return json_build_object('ok', false, 'reason', 'not_enough', 'cost', v_cost, 'coins', v_coins);
  end if;

  update public.profiles
     set coins = coins - v_cost,
         load_count = case when p_reason = 'load_save' then coalesce(load_count, 0) + 1 else load_count end
   where id = auth.uid()
   returning coins into v_coins;
  return json_build_object('ok', true, 'cost', v_cost, 'coins', v_coins);
end;
$$;

-- 게임 저장 + 불러오기 비용 초기화
create or replace function public.save_game(p_mode text, p_round int, p_time double precision)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  insert into public.game_saves (user_id, mode, round, entry_time, updated_at)
  values (auth.uid(), p_mode, greatest(p_round, 1), greatest(p_time, 0), now())
  on conflict (user_id) do update
    set mode = excluded.mode, round = excluded.round, entry_time = excluded.entry_time, updated_at = now();
  update public.profiles set load_count = 0 where id = auth.uid();
end;
$$;

-- 상점 광고 보상 (쿨타임은 서버에서 확인)
create or replace function public.claim_ad_reward(p_type text)
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_last timestamptz;
  v_cool int := public._cfg('shop_ad_cooldown_sec', 180)::int;
  v_items int := public._cfg('shop_ad_reward_items', 5)::int;
  v_wait int;
  r record;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if p_type not in ('coins', 'remove_ads', 'stop', 'switch', 'color', 'heal') then
    raise exception 'unknown reward %', p_type;
  end if;

  select last_ad_watched_at into v_last from public.profiles where id = auth.uid() for update;
  if not found then return json_build_object('ok', false, 'reason', 'no_profile'); end if;

  -- 5초 여유
  v_wait := ceil(extract(epoch from (v_last + make_interval(secs => v_cool - 5) - now())))::int;
  if v_last is not null and v_wait > 0 then
    return json_build_object('ok', false, 'reason', 'cooldown', 'wait_sec', v_wait);
  end if;

  update public.profiles set
    last_ad_watched_at = now(),
    coins        = coins + case when p_type = 'coins' then public._cfg('shop_ad_reward_coins', 1000)::int else 0 end,
    ad_free_until = case when p_type = 'remove_ads'
                         then now() + make_interval(hours => public._cfg('shop_ad_free_hours', 50)::int)
                         else ad_free_until end,
    item_stop   = item_stop   + case when p_type = 'stop'   then v_items else 0 end,
    item_switch = item_switch + case when p_type = 'switch' then v_items else 0 end,
    item_color  = item_color  + case when p_type = 'color'  then v_items else 0 end,
    item_heal   = item_heal   + case when p_type = 'heal'   then v_items else 0 end
  where id = auth.uid()
  returning coins, ad_free_until, item_stop, item_switch, item_color, item_heal into r;

  return (jsonb_build_object('ok', true) || to_jsonb(r))::json;
end;
$$;

-- 최고 기록: 더 좋은 기록일 때만 저장
drop function if exists public.update_best_score(integer, text);
drop function if exists public.update_best_score(integer, double precision, text);
create function public.update_best_score(new_round integer, new_time double precision, target_mode text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if new_round is null or new_round < 1 or new_time is null or new_time < 0 then return false; end if;
  insert into public.mode_records as m (user_id, mode, best_round, best_time, updated_at)
  values (auth.uid(), target_mode, new_round, new_time, now())
  on conflict (user_id, mode) do update
    set best_round = excluded.best_round, best_time = excluded.best_time, updated_at = now()
    where m.best_round < excluded.best_round
       or (m.best_round = excluded.best_round and m.best_time > excluded.best_time);
  return found;
end;
$$;

-- 광고 빈도용 판 수: 본인 것만 (인자는 호환용으로 남김)
create or replace function public.increment_play_count(user_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare new_count int;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  update public.profiles set play_count = coalesce(play_count, 0) + 1
   where id = auth.uid() returning play_count into new_count;
  return new_count;
end;
$$;

-- 실행 권한: 로그인 사용자만
do $$
declare f text;
begin
  foreach f in array array[
    'public.ensure_profile()', 'public.claim_daily_gift()',
    'public.save_session_rewards(int,int,int,int,int)', 'public.spend_coins(text)',
    'public.save_game(text,int,double precision)', 'public.claim_ad_reward(text)',
    'public.update_best_score(integer,double precision,text)', 'public.increment_play_count(uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- game_logs: 본인 기록만 추가 가능
drop policy if exists "Enable insert for authenticated users only" on public.game_logs;
create policy "Users can insert own game logs" on public.game_logs
  for insert to authenticated with check (auth.uid() = user_id);
