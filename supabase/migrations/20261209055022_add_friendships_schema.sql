create table public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  addressee_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  constraint friendships_no_self check (requester_id <> addressee_id)
);

create unique index friendships_unique_unordered_pair
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));

alter table public.friendships enable row level security;

create policy "friendships_select_own"
  on public.friendships for select
  to authenticated
  using (requester_id = auth.uid() or addressee_id = auth.uid());

create table public.friend_code_attempts (
  user_id uuid not null references auth.users(id) on delete cascade,
  attempted_at timestamptz not null default now()
);

alter table public.friend_code_attempts enable row level security;
-- 직접 select/insert 정책 없음 → SECURITY DEFINER 함수 안에서만 접근 (RLS 우회)

insert into public.game_configs (config_key, value, description, category) values
  ('friend_request_daily_limit', 20, '하루에 보낼 수 있는 친구 요청 수 (KST 날짜 기준)', 'friend'),
  ('friend_code_fail_limit', 10, '1시간 내 친구 코드 오입력 허용 횟수', 'friend')
on conflict (config_key) do nothing;

alter table public.mode_records add column flag text;
