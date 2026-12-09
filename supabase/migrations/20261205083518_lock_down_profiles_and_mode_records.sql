
-- profiles: 닉네임·설정 칸만 직접 수정 가능, 직접 생성·삭제 불가
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (display_name, last_selected_option, last_is_item_mode, updated_at) on public.profiles to authenticated;

drop policy if exists "Enable insert for users based on id" on public.profiles;
drop policy if exists "Users can insert own profile" on public.profiles;
drop policy if exists "Enable update for users based on id" on public.profiles;
drop policy if exists "Users can update their own profile" on public.profiles;
drop policy if exists "Enable read access for profiles" on public.profiles;
drop policy if exists "Public read access" on public.profiles;
drop policy if exists "Users can view their own profile" on public.profiles;
drop policy if exists "profiles_select_policy" on public.profiles;
-- 남는 정책: "Public profiles are viewable by everyone"(SELECT), "Users can update own profile"(UPDATE)

-- mode_records: 읽기만 가능, 기록 저장은 update_best_score로만
revoke insert, update, delete on public.mode_records from anon, authenticated;
drop policy if exists "Enable all access for users based on user_id" on public.mode_records;
drop policy if exists "Users can insert/update their own records" on public.mode_records;
drop policy if exists "Users can upsert their own records" on public.mode_records;
drop policy if exists "Enable read access for all users" on public.mode_records;
drop policy if exists "Records are viewable by everyone" on public.mode_records;
drop policy if exists "rankings_select_policy" on public.mode_records;
-- 남는 정책: "Anyone can view records"(SELECT)

-- 금액을 인자로 받던 예전 함수: 실행 권한 회수
revoke execute on function public.add_coins_batch(uuid, integer) from public, anon, authenticated;
revoke execute on function public.increment_coin(integer) from public, anon, authenticated;
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname = 'update_user_items' loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;
