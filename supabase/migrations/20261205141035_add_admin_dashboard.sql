-- 운영 대시보드(/dashboard): 관리자 목록 + 관리자만 실행할 수 있는 통계 함수
create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admin_users enable row level security;
revoke all on public.admin_users from anon, authenticated;

insert into public.admin_users (user_id)
  select id from auth.users where lower(email) = 'wankim0916@gmail.com'
  on conflict (user_id) do nothing;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid());
$$;

create or replace function public.admin_dashboard()
returns json language plpgsql stable security definer set search_path = '' as $$
declare v json;
begin
  if auth.uid() is null or not exists (select 1 from public.admin_users where user_id = auth.uid()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  with plays as (
    select user_id, created_at as at, 'solo' as kind from public.game_logs
    union all
    select user_id, started_at, 'multi' from public.game_sessions where room_id is not null
  )
  select json_build_object(
    'generated_at', now(),
    'server', json_build_object(
      'db_size_mb', round(pg_database_size(current_database()) / 1048576.0, 1),
      'db_limit_mb', 500,
      'storage_mb', (select round(coalesce(sum((metadata->>'size')::bigint), 0) / 1048576.0, 1) from storage.objects),
      'storage_limit_mb', 1024,
      'db_connections', (select count(*) from pg_stat_activity where datname = current_database()),
      'max_connections', (select setting::int from pg_settings where name = 'max_connections'),
      'auth_users', (select count(*) from auth.users),
      'active_30d', (select count(*) from auth.users where last_sign_in_at > now() - interval '30 days'),
      'mau_limit', 50000,
      'signups_7d', (select count(*) from auth.users where created_at > now() - interval '7 days'),
      'rooms_open', (select count(*) from public.rooms),
      'rooms_playing', (select count(*) from public.rooms where status = 'playing'),
      'players_in_rooms', (select count(*) from public.room_participants),
      'visitors_today', (select today_count from public.site_stats where id = 'global'),
      'visitors_total', (select total_count from public.site_stats where id = 'global'),
      'coins_in_circulation', (select coalesce(sum(coins), 0) from public.profiles),
      'games_today', (select count(*) from plays where (at at time zone 'Asia/Seoul')::date = (now() at time zone 'Asia/Seoul')::date)
    ),
    'tables', (select coalesce(json_agg(t), '[]'::json) from (
      select relname as name, round(pg_total_relation_size(relid) / 1024.0)::int as size_kb, n_live_tup as rows
      from pg_stat_user_tables where schemaname = 'public'
      order by pg_total_relation_size(relid) desc limit 10) t),
    'daily', (select coalesce(json_agg(t order by t.day), '[]'::json) from (
      select to_char(d, 'YYYY-MM-DD') as day,
        (select count(*) from plays p where (p.at at time zone 'Asia/Seoul')::date = d::date and p.kind = 'solo') as solo,
        (select count(*) from plays p where (p.at at time zone 'Asia/Seoul')::date = d::date and p.kind = 'multi') as multi,
        (select count(distinct p.user_id) from plays p where (p.at at time zone 'Asia/Seoul')::date = d::date) as players,
        (select count(*) from auth.users u where (u.created_at at time zone 'Asia/Seoul')::date = d::date) as signups,
        (select coalesce(sum(s.paid_coins), 0) from public.game_sessions s where (s.started_at at time zone 'Asia/Seoul')::date = d::date) as coins,
        (select count(*) from public.game_sessions s where (s.started_at at time zone 'Asia/Seoul')::date = d::date and s.flag is not null) as flagged
      from generate_series((now() at time zone 'Asia/Seoul')::date - 29, (now() at time zone 'Asia/Seoul')::date, interval '1 day') d) t),
    'hourly', (select coalesce(json_agg(t order by t.hour), '[]'::json) from (
      select h as hour, (select count(*) from plays p where p.at >= h and p.at < h + interval '1 hour') as games
      from generate_series(date_trunc('hour', now()) - interval '23 hours', date_trunc('hour', now()), interval '1 hour') h) t),
    'modes', (select coalesce(json_agg(t order by t.games desc), '[]'::json) from (
      select mode, count(*) as games from public.game_logs
      where created_at > now() - interval '30 days' group by mode) t),
    'flagged', (select coalesce(json_agg(t), '[]'::json) from (
      select s.id, s.started_at, case when s.room_id is null then '혼자' else '멀티' end as kind, s.mode, s.flag,
        s.verified_round, s.answer_count, coalesce(p.display_name, left(s.user_id::text, 8)) as player
      from public.game_sessions s left join public.profiles p on p.id = s.user_id
      where s.flag is not null order by s.started_at desc limit 20) t)
  ) into v;
  return v;
end $$;

revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.admin_dashboard() from public, anon;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.admin_dashboard() to authenticated;
