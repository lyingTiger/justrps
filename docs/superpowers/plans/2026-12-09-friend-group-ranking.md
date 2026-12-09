# 친구 그룹 랭킹 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 친구 요청/수락 기반 관계와 "친구 그룹 안에서만 겨루는" 랭킹 조회를 추가한다. (시즌제, 명예의 전당, 스트릭 확장, 힌트 아이템, 공유 카드는 별도 플랜 — 이번 범위 아님)

**Architecture:** 새 테이블 `friendships`(요청/수락 상태)와 `friend_code_attempts`(오입력 횟수 제한)를 추가하고, 모든 변경은 SECURITY DEFINER 서버 함수(`send_friend_request`/`accept_friend_request`/`remove_friend`)로만 한다. 조회는 친구 목록·받은 요청은 RLS로 보호된 테이블을 클라이언트가 직접 읽고, 그룹 랭킹은 전용 함수 `get_friend_group_ranking`으로 `mode_records`를 조회한다(전체 랭킹 로직과 완전히 분리). `mode_records`에 `flag` 컬럼을 추가해 `sync_game_session`이 의심 기록(`'fast'`)을 표시하고, 모든 랭킹 조회가 이를 제외한다. 클라이언트는 새 훅 `useFriends`로 상태를 관리하고, `SettingsPage`에 친구 관리 UI를, `RankingPage`에 "전체/친구" 범위 토글을 추가한다.

**Tech Stack:** Supabase (Postgres, SECURITY DEFINER PL/pgSQL 함수, RLS), React + TypeScript, supabase-js.

**Spec:** `docs/superpowers/specs/2026-12-07-friend-group-ranking-design.md` (전체 설계 중 "1. 친구 관계", "6. 시즌제"의 의심 기록 제외 기준, "결정된 설계 > DB/서버 함수" 중 친구 관련 부분만 이번 범위)

## Global Constraints

- 코인·아이템·기록을 바꾸는 함수는 전부 SECURITY DEFINER, `authenticated`만 실행 가능, `anon`/`public` 실행 권한 회수.
- 모든 신규 함수는 첫 줄에서 `auth.uid()`를 확인하고 NULL이면 예외를 낸다. 사용자 ID는 파라미터로 받지 않고 항상 `auth.uid()`로 구한다.
- 수정·삭제 조건에는 반드시 본인(`auth.uid()`)을 포함한다.
- 모든 신규 함수는 `set search_path = public`을 지정한다.
- 그룹 랭킹 계산은 전체 랭킹(`mode_records`의 전체 순위 로직)과 완전히 분리된 별도 조회여야 한다 (안티골).
- 친구 연결은 코드 기반 1:1 요청·수락만 가능하다. 공개 친구 목록 노출이나 링크만으로 대량 추가되는 구조는 금지.
- 요청 제한값: `friend_request_daily_limit` 기본 20 (KST 날짜 기준 하루), `friend_code_fail_limit` 기본 10 (최근 1시간 오입력 기준).
- DB 테이블/함수 변경은 적용 전 SQL을 사용자에게 보여주고 확인받은 뒤 적용한다. 적용한 SQL은 `supabase/migrations/`에도 파일로 남긴다.
- main에 직접 push하지 않는다. 이번 작업은 새 브랜치에서 진행한다.
- 커밋 메시지는 한국어로 작성한다.

## Review Focus

- 동시에 양방향 요청(A→B, B→A 동시 전송)이 들어와도 중복/역방향 관계 행이 두 개 생기지 않아야 한다 (unique index로 막기).
- 이미 친구(`accepted`)이거나 대기중(`pending`)인 상대에게 다시 요청을 보내면 거부되어야 한다.
- 의심 기록(`flag='fast'`)은 친구 그룹 랭킹에 노출되면 안 된다 — `sync_game_session`이 `mode_records.flag`를 정확히 반영하는지.
- `get_friend_group_ranking`은 RLS를 우회하는 SECURITY DEFINER이므로, 조건이 누락되면 친구가 아닌 유저의 기록까지 노출될 수 있다 — WHERE 조건이 "본인 또는 accepted 친구"로 정확히 제한되는지.
- 받은 친구 요청을 거절(취소)하는 별도 함수가 없다 — `remove_friend`가 `pending` 상태 요청도 지울 수 있어야 하고, UI의 "거절" 동작이 이 함수를 호출하는지.

---

## Task 1: DB 스키마 — 친구 관계 테이블 & 의심 기록 컬럼

**Files:**
- Create: `supabase/migrations/<version>_add_friendships_schema.sql` (적용된 마이그레이션 버전과 동일한 파일명으로 사후 생성)

**Interfaces:**
- Produces: `public.friendships(id, requester_id, addressee_id, status, created_at, responded_at)`, `public.friend_code_attempts(user_id, attempted_at)`, `public.mode_records.flag`(text, nullable), `game_configs` 키 `friend_request_daily_limit`(20), `friend_code_fail_limit`(10).이후 모든 태스크가 이 스키마를 전제로 한다.

- [ ] **Step 1: 아래 SQL을 사용자에게 보여주고 적용 확인을 받는다**

```sql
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
```

- [ ] **Step 2: 사용자 확인 후 `mcp__Supabase__apply_migration`으로 적용** (name: `add_friendships_schema`)

- [ ] **Step 3: `mcp__Supabase__list_migrations`로 방금 적용된 버전 확인 후, 같은 SQL을 `supabase/migrations/<version>_add_friendships_schema.sql`로 저장**

- [ ] **Step 4: 검증 — `mcp__Supabase__execute_sql`로 아래 쿼리 실행, 모두 기대값과 일치하는지 확인**

```sql
select count(*) from pg_tables where schemaname='public' and tablename in ('friendships','friend_code_attempts'); -- 2
select count(*) from information_schema.columns where table_schema='public' and table_name='mode_records' and column_name='flag'; -- 1
select config_key, value from public.game_configs where config_key in ('friend_request_daily_limit','friend_code_fail_limit'); -- 20, 10
```

- [ ] **Step 5: Commit** (마이그레이션 파일만)

```bash
git add supabase/migrations/
git commit -m "feat: 친구 관계 테이블과 의심 기록 컬럼 추가"
```

---

## Task 2: DB 함수 — 친구 요청/수락/삭제 & 그룹 랭킹 조회

**Files:**
- Create: `supabase/migrations/<version>_add_friend_functions.sql`
- Modify (DB function only, no local file diff needed beyond the migration): `sync_game_session` — `mode_records` upsert에 `flag` 반영

**Interfaces:**
- Consumes: Task 1의 `friendships`, `friend_code_attempts`, `game_configs`, `mode_records.flag`.
- Produces: RPC `send_friend_request(p_code text) returns json` (`{ok: boolean, reason?: text}`, reason ∈ `empty|not_found|self|already_exists|daily_limit|too_many_fails`), `accept_friend_request(p_requester_user_id uuid) returns boolean`, `remove_friend(p_friend_user_id uuid) returns boolean`, `get_friend_group_ranking(p_mode text) returns table(user_id uuid, display_name text, best_round int, best_time double precision, is_me boolean)` (정렬 완료: `best_round desc, best_time asc`). 이후 Task 3(`useFriends`)과 Task 5(`RankingPage`)가 이 네 함수를 호출한다.

- [ ] **Step 1: 아래 SQL을 사용자에게 보여주고 적용 확인을 받는다**

```sql
create or replace function public.send_friend_request(p_code text)
returns json
language plpgsql
security definer
set search_path = public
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
set search_path = public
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
set search_path = public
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
set search_path = public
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

-- sync_game_session: mode_records upsert에 flag 반영 (의심 기록 'fast' 표시)
-- 기존 함수 전체를 그대로 유지하고, "if v_wrong_round is not null and s.room_id is null then" 블록의
-- insert 문만 아래로 교체한 버전으로 create or replace 한다:
--   insert into public.mode_records as m (user_id, mode, best_round, best_time, flag, updated_at)
--   values (s.user_id, s.mode, v_wrong_round, round(v_wrong_t::numeric, 2)::double precision,
--           case when v_fast then 'fast' else null end, now())
--   on conflict (user_id, mode) do update
--     set best_round = excluded.best_round, best_time = excluded.best_time, flag = excluded.flag, updated_at = now()
--     where m.best_round < excluded.best_round
--        or (m.best_round = excluded.best_round and m.best_time > excluded.best_time);
-- (나머지 함수 본문은 현재 운영 DB의 정의와 동일하게 유지)
```

> 마지막 `sync_game_session` 교체는 실제 적용 시 `mcp__Supabase__execute_sql`로 현재 함수 정의(`pg_get_functiondef`)를 다시 조회해, 위 한 줄만 바꾼 전체 `create or replace function`을 만들어 사용자에게 보여준다 (함수 본문이 길어 이 문서에는 변경 지점만 표시).

- [ ] **Step 2: 사용자 확인 후 `mcp__Supabase__apply_migration`으로 적용** (name: `add_friend_functions`)

- [ ] **Step 3: `mcp__Supabase__list_migrations`로 버전 확인 후 `supabase/migrations/<version>_add_friend_functions.sql`로 저장**

- [ ] **Step 4: 검증 — `mcp__Supabase__execute_sql`로 권한 확인**

```sql
select routine_name, grantee, privilege_type from information_schema.routine_privileges
where routine_schema='public'
  and routine_name in ('send_friend_request','accept_friend_request','remove_friend','get_friend_group_ranking')
order by 1,2;
```
Expected: 네 함수 모두 `grantee='authenticated'`만 보이고 `anon`/`public` 행이 없어야 한다.

- [ ] **Step 5: 검증 — 테스트 계정 없이 구조만 호출 확인 (현재 로그인 세션 기준 실행은 Task 7에서)**

```sql
select pg_get_functiondef('public.get_friend_group_ranking(text)'::regprocedure);
```
Expected: WHERE 절에 `m.user_id = v_uid` 와 `friendships ... status = 'accepted'` 조건이 포함되어 있는지 눈으로 확인.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/
git commit -m "feat: 친구 요청·수락·삭제·그룹 랭킹 서버 함수 추가"
```

---

## Task 3: 클라이언트 — `useFriends` 훅

**Files:**
- Create: `src/hooks/useFriends.ts`

**Interfaces:**
- Consumes: Task 2의 RPC `send_friend_request`, `accept_friend_request`, `remove_friend`; Supabase 테이블 `friendships`(select, RLS로 본인 관련 행만), `profiles`(select, 공개).
- Produces:
```ts
export interface FriendEntry { userId: string; displayName: string; }
export interface SendFriendRequestResult { ok: boolean; reason?: string; }
export function useFriends(): {
  friends: FriendEntry[];
  pendingReceived: FriendEntry[];
  loading: boolean;
  sendRequest: (code: string) => Promise<SendFriendRequestResult>;
  acceptRequest: (requesterId: string) => Promise<boolean>;
  removeFriend: (friendId: string) => Promise<boolean>;
  refresh: () => Promise<void>;
}
```
Task 4(`SettingsPage`)와 Task 5(`RankingPage`)가 이 반환값을 사용한다.

- [ ] **Step 1: `fetchFriendData` 내부 함수 작성**
  1. `supabase.auth.getUser()`로 내 id 조회.
  2. `supabase.from('friendships').select('requester_id, addressee_id, status').or(`requester_id.eq.${myId},addressee_id.eq.${myId}`)` 로 내가 걸린 모든 행 조회.
  3. `status==='accepted'`인 행에서 상대 id 목록, `status==='pending' && addressee_id===myId`인 행에서 요청자 id 목록을 각각 뽑는다.
  4. 두 id 목록을 합쳐 `supabase.from('profiles').select('id, display_name').in('id', ids)`로 한 번에 조회 후 `Map<string,string>`으로 변환.
  5. `friends`/`pendingReceived` state를 `FriendEntry[]`로 채운다.

- [ ] **Step 2: `sendRequest(code)` — `supabase.rpc('send_friend_request', { p_code: code })` 호출, 성공 시 `refresh()` 호출 후 결과 반환**

- [ ] **Step 3: `acceptRequest(requesterId)` — `supabase.rpc('accept_friend_request', { p_requester_user_id: requesterId })` 호출, 성공 시 `refresh()`, boolean 반환**

- [ ] **Step 4: `removeFriend(friendId)` — `supabase.rpc('remove_friend', { p_friend_user_id: friendId })` 호출 (받은 요청 거절에도 재사용), 성공 시 `refresh()`, boolean 반환**

- [ ] **Step 5: `useEffect`로 마운트 시 1회 `refresh()` 실행, `loading` state로 초기 로딩 표시**

- [ ] **Step 6: 로컬 개발 서버(`npm run dev`, 이미 로그인된 두 테스트 계정 중 하나)에서 콘솔 로그로 `friends`/`pendingReceived`가 빈 배열로 정상 반환되는지 수동 확인**

- [ ] **Step 7: Commit**

```bash
git add src/hooks/useFriends.ts
git commit -m "feat: 친구 관계 조회·요청 훅 추가"
```

---

## Task 4: 클라이언트 — `SettingsPage` 친구 관리 UI

**Files:**
- Modify: `src/SettingsPage.tsx`
- Modify: `src/App.tsx` (SettingsPage 호출부에 `useFriends` 결과 전달)
- Modify: `src/constants/translations.ts` (`settings` 블록, en/ko 양쪽)

**Interfaces:**
- Consumes: Task 3의 `useFriends()` 반환값 전체.
- Produces: 없음 (UI 말단).

- [ ] **Step 1: `translations.ts`의 `settings`(en, ko) 블록에 키 추가**

| key | en | ko |
|---|---|---|
| `friend_section_title` | "Friends" | "친구" |
| `friend_code_placeholder` | "Friend code" | "친구 코드" |
| `friend_send_request_btn` | "Send Request" | "요청 보내기" |
| `friend_pending_title` | "Friend Requests" | "받은 친구 요청" |
| `friend_accept_btn` | "Accept" | "수락" |
| `friend_reject_btn` | "Reject" | "거절" |
| `friend_list_title` | "My Friends" | "친구 목록" |
| `friend_remove_btn` | "Remove" | "삭제" |
| `friend_empty` | "No friends yet" | "아직 친구가 없어요" |
| `friend_err_not_found` | "No user with that code" | "그런 코드를 쓰는 유저가 없어요" |
| `friend_err_self` | "That's your own code" | "내 코드는 입력할 수 없어요" |
| `friend_err_already_exists` | "Already friends or pending" | "이미 친구거나 요청이 대기중이에요" |
| `friend_err_daily_limit` | "Too many requests today" | "오늘 보낼 수 있는 요청을 다 썼어요" |
| `friend_err_too_many_fails` | "Too many wrong codes, try later" | "코드를 너무 많이 틀렸어요. 잠시 후 다시 시도해주세요" |
| `friend_request_sent` | "Request sent!" | "요청을 보냈어요!" |

- [ ] **Step 2: `SettingsPageProps`에 추가**

```ts
friends: FriendEntry[];
pendingReceived: FriendEntry[];
onSendFriendRequest: (code: string) => Promise<{ ok: boolean; reason?: string }>;
onAcceptFriendRequest: (requesterId: string) => Promise<void>;
onRemoveFriend: (friendId: string) => Promise<void>;
```

- [ ] **Step 3: 추천 코드 섹션(기존 `referralCode && (...)` 블록) 바로 아래에 새 섹션 추가**
  - 코드 입력 `<input>` + `friend_send_request_btn` 버튼 → `onSendFriendRequest(input)` 호출, 결과의 `reason`을 위 번역 키로 매핑해 버튼 아래 작은 텍스트로 표시 (기존 `copied` 상태 토글과 같은 패턴으로 2초 후 사라지게).
  - `pendingReceived.length > 0`일 때만 "받은 친구 요청" 목록: 각 행에 `displayName` + `friend_accept_btn`(→`onAcceptFriendRequest(userId)`) + `friend_reject_btn`(→`onRemoveFriend(userId)`).
  - "친구 목록": `friends.length === 0`이면 `friend_empty` 텍스트, 아니면 각 행에 `displayName` + `friend_remove_btn`(→`onRemoveFriend(userId)`). 기존 회원탈퇴 버튼과 같은 빨간 계열 스타일(`border-red-900 text-red-500`) 재사용.

- [ ] **Step 4: `App.tsx`에서 `useFriends()` 호출, `SettingsPage`에 props 연결**

```tsx
const { friends, pendingReceived, sendRequest, acceptRequest, removeFriend } = useFriends();
// ...
<SettingsPage
  ...
  friends={friends}
  pendingReceived={pendingReceived}
  onSendFriendRequest={sendRequest}
  onAcceptFriendRequest={acceptRequest}
  onRemoveFriend={removeFriend}
/>
```

- [ ] **Step 5: `npm run dev` 실행 중인 상태에서, 테스트 계정 두 개로 설정 화면 진입 → 서로의 추천 코드로 요청 보내기 → 받은 요청에서 수락 → 양쪽 친구 목록에 표시되는지 브라우저로 직접 확인. 삭제 버튼으로 관계가 사라지는지도 확인**

- [ ] **Step 6: Commit**

```bash
git add src/SettingsPage.tsx src/App.tsx src/constants/translations.ts
git commit -m "feat: 설정 화면에 친구 요청·수락·삭제 UI 추가"
```

---

## Task 5: 클라이언트 — `RankingPage` 친구 그룹 랭킹 탭

**Files:**
- Modify: `src/RankingPage.tsx`
- Modify: `src/constants/translations.ts` (`ranking` 블록, en/ko 양쪽)

**Interfaces:**
- Consumes: RPC `get_friend_group_ranking(p_mode text)` (Task 2), 기존 `modes`/`activeMode` state.
- Produces: 없음 (UI 말단, 이번 플랜의 마지막 기능 조각).

- [ ] **Step 1: `translations.ts`의 `ranking`(en, ko) 블록에 키 추가**

| key | en | ko |
|---|---|---|
| `scope_all` | "All" | "전체" |
| `scope_friends` | "Friends" | "친구" |
| `friend_scope_hint` | "Add friends in Settings to see them here" | "설정 화면에서 친구를 추가해 보세요" |

- [ ] **Step 2: `RankingPage`에 scope state 추가**

```ts
const [scope, setScope] = useState<'all' | 'friends'>('all');
```
`myBestLabel` 탭일 때는 scope 토글을 숨긴다(친구 그룹 랭킹은 모드별 기록 기준이라 "내 기록" 탭과 양립하지 않음).

- [ ] **Step 3: 모드 탭 목록 아래, 랭킹 리스트 위에 scope 토글 UI 추가** (`activeMode !== myBestLabel`일 때만 렌더): `scope_all`/`scope_friends` 두 버튼, 기존 모드 탭과 같은 활성/비활성 스타일(`text-[#FF9900]` vs `text-zinc-600`) 재사용.

- [ ] **Step 4: `fetchRankings`를 분기**
  - `scope === 'friends'`이고 `activeMode !== myBestLabel`이면: `supabase.rpc('get_friend_group_ranking', { p_mode: activeMode })` 호출 → 결과를 `best_round desc, best_time asc`로 이미 정렬된 순서 그대로 `rank: index+1`을 매겨 `RankingRecord[]`로 변환 (`profiles.display_name` 대신 함수가 반환한 `display_name` 그대로 사용).
  - 그 외(`scope === 'all'` 또는 `myBestLabel`)는 기존 로직 그대로 유지.
  - `scope`를 `useEffect`의 의존성 배열(`[activeMode, myUserId]` → `[activeMode, myUserId, scope]`)에 추가.

- [ ] **Step 5: 친구 그룹 결과가 "본인 1명뿐"일 때(길이 1이고 그 1명이 `is_me`) 리스트 아래에 `friend_scope_hint` 텍스트 표시**

- [ ] **Step 6: `npm run dev`로 두 테스트 계정이 서로 친구인 상태에서 랭킹 화면 → 친구 토글 선택 → 두 사람의 기록만 보이는지, 친구 삭제 후에는 본인만 보이는지 브라우저로 확인**

- [ ] **Step 7: Commit**

```bash
git add src/RankingPage.tsx src/constants/translations.ts
git commit -m "feat: 랭킹 화면에 친구 그룹 범위 토글 추가"
```

---

## Task 6: 통합 검증 & 기록

**Files:**
- Modify: `docs/history.md`

**Interfaces:**
- Consumes: Task 1–5의 전체 결과.
- Produces: 없음 (검증 + 인수인계 기록).

- [ ] **Step 1: Playwright로 두 개의 실제 테스트 계정을 로컬 dev 서버(`npm run dev`)에 가입시키고, 각자 추천 코드를 설정 화면에서 확인**

- [ ] **Step 2: 계정 A에서 계정 B의 코드로 `send_friend_request` 실행 → 계정 B 설정 화면에 받은 요청으로 뜨는지 확인. 같은 코드로 다시 `send_friend_request`를 실행해 `already_exists`로 거부되는지도 확인 (중복/역방향 요청 방지)**

- [ ] **Step 3: 계정 B가 수락 전에 `remove_friend`로 요청을 거절 → 양쪽 목록에서 사라지는지 확인. 다시 계정 A가 요청을 보내고, 이번에는 계정 B가 수락 → 양쪽 친구 목록에 서로 뜨는지, 랭킹 화면 친구 탭에 둘 다 보이는지 확인. 둘 중 한 명의 기존 `mode_records`를 의도적으로 `flag='fast'`로 임시 변경(SQL) 후 친구 랭킹에서 빠지는지 확인하고 원복**

- [ ] **Step 4: 계정 A가 `remove_friend` 실행 → 양쪽 친구 목록에서 사라지고 랭킹 친구 탭이 본인만 남는지 확인**

- [ ] **Step 5: `mcp__Supabase__execute_sql`로 테스트 계정 두 개의 `friendships`/`mode_records`/`profiles` 행을 정리(delete)하거나, `delete_my_account()`로 두 계정을 탈퇴 처리해 운영 데이터를 깨끗하게 되돌린다**

- [ ] **Step 6: `docs/history.md`에 이번 작업 요약 추가 (친구 그룹 랭킹: 테이블/함수/UI 요약, 다음은 시즌제·명예의 전당·힌트 아이템·공유 카드가 남았다는 메모)**

- [ ] **Step 7: Commit**

```bash
git add docs/history.md
git commit -m "docs: 친구 그룹 랭킹 작업 기록 추가"
```

- [ ] **Step 8: 브랜치를 origin에 push하고, 사용자 확인 후 병합 (main 직접 push 금지)**

```bash
git push -u origin <branch-name>
```
