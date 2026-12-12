-- 출석 보상 7일 주기 (2026-12-12 대장 확정)
-- 1일 STOP, 2일 SWITCH, 3일 COLOR(MONO), 4일 HEAL, 5일 HINT, 6일 HINT×2, 7일 FLASH, 8일차부터 반복, 코인 없음
-- 연속 출석 일수(login_streak)는 12/11부터 쌓인 값을 그대로 이어서 씀
-- ⚠ 적용 시점: 화면 PR(출석 팝업 7일 표시)을 main에 머지하는 날 같이 적용

-- 1) 혼자 하기 전용 아이템 재고 칸
alter table public.profiles
  add column if not exists item_hint  integer not null default 0,
  add column if not exists item_flash integer not null default 0;

-- 2) 출석 보상 (반환값은 예전처럼 boolean: 오늘 처음 받았으면 true)
create or replace function public.claim_daily_gift()
returns boolean
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_today text := to_char((now() at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD');
  v_yesterday text := to_char((now() at time zone 'Asia/Seoul')::date - 1, 'YYYY-MM-DD');
  v_streak int;
  v_day int;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;

  select case when last_login_date = v_yesterday then login_streak + 1 else 1 end
    into v_streak
    from public.profiles
   where id = auth.uid() and last_login_date is distinct from v_today
   for update;
  if not found then return false; end if;

  v_day := ((v_streak - 1) % 7) + 1;  -- 1~7일차

  update public.profiles set
    item_stop   = item_stop   + case when v_day = 1 then 1 else 0 end,
    item_switch = item_switch + case when v_day = 2 then 1 else 0 end,
    item_color  = item_color  + case when v_day = 3 then 1 else 0 end,
    item_heal   = item_heal   + case when v_day = 4 then 1 else 0 end,
    item_hint   = item_hint   + case v_day when 5 then 1 when 6 then 2 else 0 end,
    item_flash  = item_flash  + case when v_day = 7 then 1 else 0 end,
    login_streak = v_streak,
    last_login_date = v_today
  where id = auth.uid();

  return true;
end;
$$;

revoke all on function public.claim_daily_gift() from public, anon;
grant execute on function public.claim_daily_gift() to authenticated;
