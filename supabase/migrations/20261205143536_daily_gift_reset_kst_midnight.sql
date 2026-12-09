CREATE OR REPLACE FUNCTION public.claim_daily_gift()
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  -- 한국 시간 자정 초기화 (게임 코인 하루 상한과 같은 기준)
  v_today text := to_char((now() at time zone 'Asia/Seoul')::date, 'YYYY-MM-DD');
  n int := public._cfg('daily_gift_item_count', 1)::int;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  update public.profiles
     set item_stop = item_stop + n, item_switch = item_switch + n, item_color = item_color + n,
         last_login_date = v_today
   where id = auth.uid() and last_login_date is distinct from v_today;
  return found;
end;
$function$;
