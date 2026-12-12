-- OAuth(구글·카카오) 가입자의 추천 코드 저장용
-- 이메일 가입은 signUp options.data로 pending_referral_code가 바로 들어가지만,
-- OAuth는 Supabase가 리다이렉트 중에 계정을 만들어서 클라이언트가 메타데이터를 넣을 방법이 없음.
-- 그래서 로그인 뒤 별도로 호출해서 채워준다.
create or replace function public.set_pending_referral(p_code text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_created_at timestamptz;
  v_code text := upper(btrim(coalesce(p_code, '')));
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if v_code = '' or length(v_code) <> 6 then return false; end if;

  select created_at into v_created_at from auth.users where id = v_uid;
  if v_created_at is null or v_created_at < now() - interval '24 hours' then
    return false; -- 가입한 지 오래된 계정은 추천 적용 안 함
  end if;

  update public.profiles
     set pending_referral_code = v_code
   where id = v_uid
     and pending_referral_code is null
     and referred_by is null;

  return found;
end;
$$;

revoke execute on function public.set_pending_referral(text) from public, anon;
grant execute on function public.set_pending_referral(text) to authenticated;
