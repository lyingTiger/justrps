-- 연속 출석(스트릭) 카운터 추가
alter table public.profiles add column if not exists login_streak int not null default 0;

-- 일일 접속 보상: 확인 버튼을 누르는 순간에 출석+보상을 같이 처리(기존과 동일),
-- 추가로 "어제도 받았으면 +1, 아니면 1로 리셋" 하는 연속 출석일 계산만 더함
create or replace function public.claim_daily_gift()
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_today text := to_char((now() at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD');
  v_yesterday text := to_char((now() at time zone 'Asia/Seoul')::date - 1, 'YYYY-MM-DD');
  n int := public._cfg('daily_gift_item_count', 1)::int;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  update public.profiles
     set item_stop = item_stop + n, item_switch = item_switch + n, item_color = item_color + n,
         login_streak = case when last_login_date = v_yesterday then login_streak + 1 else 1 end,
         last_login_date = v_today
   where id = auth.uid() and last_login_date is distinct from v_today;
  return found;
end;
$$;
