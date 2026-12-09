
select setval('public.game_configs_id_seq', (select max(id) from public.game_configs));

-- ===== 추천인 보상: 추천 코드 방식 =====
alter table public.profiles
  add column if not exists referral_code text,
  add column if not exists pending_referral_code text,
  add column if not exists referred_by uuid references public.profiles(id) on delete set null,
  add column if not exists referral_rewarded_at timestamptz;

-- 헷갈리는 글자(0,O,1,I,L) 뺀 6자리 코드
create or replace function public._new_referral_code()
returns text language plpgsql volatile set search_path = '' as $$
declare
  chars text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  code text;
begin
  loop
    code := '';
    for i in 1..6 loop
      code := code || substr(chars, 1 + floor(random() * length(chars))::int, 1);
    end loop;
    exit when not exists (select 1 from public.profiles where referral_code = code);
  end loop;
  return code;
end;
$$;
revoke execute on function public._new_referral_code() from public, anon, authenticated;

update public.profiles set referral_code = public._new_referral_code() where referral_code is null;
alter table public.profiles alter column referral_code set default public._new_referral_code();
alter table public.profiles alter column referral_code set not null;
create unique index if not exists profiles_referral_code_key on public.profiles (referral_code);

insert into public.game_configs (config_key, value, description, category)
select k, v, d, 'referral' from (values
  ('referral_bonus_coins', 500, '추천인 보상: 양쪽에 지급하는 코인'),
  ('referral_bonus_items', 5, '추천인 보상: 양쪽에 지급하는 아이템(종류별)'),
  ('referral_max_per_user', 10, '한 사람이 추천인으로 보상받을 수 있는 최대 인원')
) as x(k, v, d)
where not exists (select 1 from public.game_configs g where g.config_key = x.k);

-- 가입 시: 가입 선물 + 입력한 추천 코드를 보관 (지급은 메일 인증 후 claim_referral에서)
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare n int := public._cfg('init_signup_item_count', 3)::int;
begin
  insert into public.profiles (id, display_name, coins, item_stop, item_switch, item_color, item_heal, pending_referral_code)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'display_name', 'Player'), 15),
    public._cfg('init_signup_coins', 300)::int, n, n, n, n,
    nullif(upper(trim(new.raw_user_meta_data->>'referral_code')), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- 추천 보상 받기: 메일 인증된 계정, 1번만, 자기 추천 불가, 추천인당 최대 인원 제한
create or replace function public.claim_referral()
returns json language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
  v_done uuid;
  v_referrer uuid;
  v_confirmed timestamptz;
  v_count int;
  v_coins int := public._cfg('referral_bonus_coins', 500)::int;
  v_items int := public._cfg('referral_bonus_items', 5)::int;
  v_max int := public._cfg('referral_max_per_user', 10)::int;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select pending_referral_code, referred_by into v_code, v_done from public.profiles where id = v_uid for update;
  if v_code is null or v_done is not null then
    return json_build_object('ok', false, 'reason', 'none');
  end if;

  select email_confirmed_at into v_confirmed from auth.users where id = v_uid;
  if v_confirmed is null then
    return json_build_object('ok', false, 'reason', 'not_confirmed');
  end if;

  select id into v_referrer from public.profiles where referral_code = v_code;
  if v_referrer is null or v_referrer = v_uid then
    update public.profiles set pending_referral_code = null where id = v_uid;
    return json_build_object('ok', false, 'reason', case when v_referrer is null then 'not_found' else 'self' end);
  end if;

  perform 1 from public.profiles where id = v_referrer for update;
  select count(*) into v_count from public.profiles where referred_by = v_referrer and referral_rewarded_at is not null;

  -- 가입자는 항상 보상
  update public.profiles set
    coins = coins + v_coins,
    item_stop = item_stop + v_items, item_switch = item_switch + v_items,
    item_color = item_color + v_items, item_heal = item_heal + v_items,
    referred_by = v_referrer, referral_rewarded_at = now(), pending_referral_code = null
  where id = v_uid;

  -- 추천인은 최대 인원까지만 보상
  if v_count < v_max then
    update public.profiles set
      coins = coins + v_coins,
      item_stop = item_stop + v_items, item_switch = item_switch + v_items,
      item_color = item_color + v_items, item_heal = item_heal + v_items
    where id = v_referrer;
  end if;

  return json_build_object('ok', true, 'coins', v_coins, 'items', v_items, 'referrer_rewarded', v_count < v_max);
end;
$$;
revoke execute on function public.claim_referral() from public, anon;
grant execute on function public.claim_referral() to authenticated;

-- 예전 함수(금액을 인자로 받음) 삭제
drop function if exists public.handle_referral_bonus(uuid, text, integer, integer);

-- ===== 회원 탈퇴 =====
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  -- 참가 중인 방에서 나가기 (트리거가 방장 위임·빈 방 삭제 처리)
  delete from public.room_participants where user_id = v_uid;
  -- 남아 있는 내가 만든 방 정리
  delete from public.rooms where creator_id = v_uid;
  -- 자동 삭제가 안 되는 기록 정리
  delete from public.game_logs where user_id = v_uid;
  delete from public.game_records where user_id = v_uid;
  delete from public.game_saves where user_id = v_uid;
  delete from public.visitor_logs where user_id = v_uid;
  -- 계정 삭제 (profiles, mode_records, room_bans는 자동 삭제)
  delete from auth.users where id = v_uid;
end;
$$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
