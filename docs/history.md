# just RPS — 작업 기록

CLAUDE.md에서 옮긴 지난 작업·해결된 문제 기록. 현재 구조와 규칙은 CLAUDE.md 참고.

## 해결된 문제 (2026-12-05)
- **방 나가기 실패 / 빈 방이 로비에 남음**: 트리거 `on_participant_leave`(함수 `handle_participant_leave()`)가 없는 칼럼 `rooms.created_by`를 참조해서 `room_participants` DELETE가 400 에러로 취소되던 문제
  - 마이그레이션 `drop_on_participant_leave_trigger`로 트리거 삭제 (빈 방 삭제와 방장 위임은 남은 트리거가 처리)
  - 남아 있던 빈 방 "01", "claudett" 정리 완료
  - 이후 `created_by` 에러 없음. 로컬에서 방 만들기 → 한 판 → 나가기 테스트 정상 (방, 참가자 기록 모두 삭제됨)
- 광고 로직(`checkAndShowAd`): 2026-02-28에 작성, 2026-12-05에 로컬 테스트 후 커밋
- **중복 트리거 정리**: 같은 일을 하던 트리거 4개(`tr_handle_exit`, `tr_sync_and_clean_rooms`, `tr_update_room_stats`, `trigger_update_room_info`)와 함수 5개(`handle_participant_leave` 포함)를 마이그레이션 `consolidate_room_participants_triggers`로 트리거 1개·함수 1개로 합침
  - 롤백 트랜잭션 테스트로 인원수 갱신, 방장 위임, 빈 방 삭제 확인

- **`App.tsx` 화면 분리**: 렌더 JSX를 `src/screens/`의 컴포넌트 7개로 옮김 (2,397줄 → 약 1,970줄). 상태와 로직은 App에 그대로 둠

- **훅 분리 (1단계)**: 원격 설정, 다국어, 효과음을 `src/hooks/`로 옮김 (동작 변경 없음)

- **보안 1단계**: 남의 코인·아이템을 바꿀 수 있던 함수에 본인 확인 추가, `anon` 실행 권한 회수, 아이템 공격과 이탈 처리를 서버 함수로 옮기고 넓은 수정 정책 삭제 (마이그레이션 `secure_coin_item_rpcs_and_add_use_item`, `add_mark_player_left`, `drop_broad_room_participants_update_policy`). 혼자 남았을 때 힐이 차감되지 않던 버그도 수정

- **보안 2단계 (서버 함수 전환)**: 코인·아이템·기록 변경을 서버 함수로 옮김. 가입 선물이 지급되지 않던 문제, 이어하기 코인이 DB에서 차감되지 않던 문제, `update_best_score` 충돌 에러, `game_logs`에 남의 id로 기록 가능하던 문제 수정
- **보안 2단계 마무리 (직접 쓰기 권한 닫기)**: `profiles`는 `display_name`, `last_selected_option`, `last_is_item_mode`, `updated_at`만 직접 수정 가능 (생성·삭제 불가), `mode_records`는 읽기만, 예전 함수 `add_coins_batch`·`update_user_items`·`increment_coin` 실행 권한 회수, 중복 정책 정리 (마이그레이션 `lock_down_profiles_and_mode_records`)
- **가입 선물 소급 지급**: 2026-12-05 이전 가입자 18명 전원에게 300코인 + 아이템 3세트 지급 (예전에 받은 사람은 중복)
- **멀티 오답 게임오버 버그**: 커밋 `f271b9d`에서 오답 처리가 연출 함수로 바뀌며 DB 탈락 표시와 기록 저장이 빠졌던 것 복구. 멀티 방에 처음부터 혼자 시작한 연습 게임은 `start_game_session`/`sync_game_session`으로 검증해서 혼자 하기 랭킹에 반영
- **추천인 보상 재구현** (추천 코드 방식), **회원 탈퇴 동작하게 수정**, **얼음 효과음** `public/sound/ice.wav` 추가 (`useSound`의 `playIceSound`, 음소거·볼륨 적용)

- **예전 화면 정리**: `src/hooks/useVersionCheck.ts`가 5분마다·탭으로 돌아올 때 서버 `index.html`의 JS 파일 이름을 비교 → 새 버전이면 로비 등 게임 밖 화면에서 자동 새로고침
- **한 계정 한 곳 접속**: 로그인 직후(이메일은 바로, 구글·카카오는 `pending_signout_others` 표시로 복귀 후) `signOut({ scope: 'others' })`. 끊긴 쪽은 1분마다 `getUser()` 실패를 보고 게임이 끝난 뒤 로그아웃 팝업
- **검증 2단계 (예전 경로 닫기)**: `update_best_score`, 예전 `save_game(text,int,double)` 실행 권한과 `game_logs` 직접 INSERT 회수 (마이그레이션 `close_old_unverified_record_paths`). 기록·저장·게임 로그는 이제 `sync_game_session`(서버 함수 안)으로만 남음

- **멀티 게임 서버 검증**: 방장이 `start_multi_game(room_id)`로 시작 → 서버가 `room_games`에 시드 발급 → 참가자마다 `start_game_session(mode, 'multi', room_id)`(같은 판이면 같은 세션 반환) → 끝날 때 `sync_game_session(... 'finish')`가 다시 판정해서 코인·아이템 지급. 방 게임은 오답 뒤 입력 거부, 저장 불가, 혼자 하기 랭킹·`game_logs`에는 반영 안 함. 방에 혼자면 기존처럼 연습 게임(`'new'`). 서버 세션이 없는 판은 보상 없음. 예전 `save_session_rewards`(클라이언트가 보낸 코인 수를 지급)는 실행 권한 회수 (마이그레이션 `revoke_save_session_rewards`) → 게임 코인·아이템은 `sync_game_session`으로만 지급
- **로그아웃**: `signOut({ scope: 'local' })`로 이 기기만 로그아웃

- **방 권한 정리** (마이그레이션 `lock_down_rooms`): 방 만들기 `create_room`, 입장 `join_room`(비밀번호·인원·강퇴 확인), 강퇴 `kick_player`(방장만, `room_bans`에 기록해 재입장 불가), 라운드 1등 시간 `record_round_clear`(참가자만, 처음 한 번만)는 서버 함수로만. 비밀번호는 `room_passwords`(읽기 불가)에 두고 `rooms.has_password`만 공개. `rooms`는 직접 추가·삭제 불가, 방장은 `status`·`round_clear_times`·`first_cleared_*`만 수정. `room_participants`는 직접 추가 불가, 삭제는 본인 행만. 방 나가기는 본인 참가 기록만 지우면 트리거가 방장 위임·빈 방 삭제

- **운영 대시보드 `/dashboard`** (2026-12-05): 별도 페이지 `dashboard/index.html` → `src/dashboard/AdminDashboard.tsx` (Vite 2페이지 빌드, `vercel.json`이 `/dashboard` 연결, 광고·검색 노출 없음)
  - 데이터는 서버 함수 `admin_dashboard()` 하나 (관리자만, 서버 사용량·테이블 용량·30일 게임·24시간 게임·모드·의심 기록). 관리자 목록은 `admin_users`(읽기 불가), 확인은 `is_admin()` (마이그레이션 `add_admin_dashboard`)
  - 게임 화면 왼쪽 메뉴에 관리자·PC(lg 이상)일 때만 DASHBOARD 링크
  - 공용 코드는 `assets/chunk-*.js`로 빌드 (게임 입력 파일 `index-*.js` 이름은 `useVersionCheck`가 사용하므로 유지)
  - API 요청 수·데이터 전송량은 DB에서 못 셈 → Supabase Usage 화면

## 2026-12-09
- **작업 규칙 추가** (CLAUDE.md): main 직접 push 금지(브랜치로 작업 후 사용자 확인 뒤 병합), DB 변경 SQL 사전 확인 후 `supabase/migrations/`에 기록, 커밋 작성자 `2Hsoft <wankim0916@gmail.com>` 고정, 대화·모델·토큰 절약 관련 세부 규칙
- **친구 그룹 랭킹 & 시즌제 설계 확정** (`docs/superpowers/specs/2026-12-07-friend-group-ranking-design.md`): 친구 관계를 요청/수락 방식으로 변경, 초대 링크(`?ref=`)는 추천 전용으로 분리, 시즌제(월 1회, `season_records`)와 명예의 전당(`hall_of_fame`) 신설, 동점·의심 기록(`flag:'fast'`) 처리 기준 통일, 친구 요청 횟수 제한, 서버 함수 공통 보안 규칙(SECURITY DEFINER에서 `auth.uid()` 직접 확인), 공유 카드 순위 표시 규칙(top3 밖·동률·친구 0명, 힌트 사용 아이콘)과 멀티플레이 결과 카드 적용, 일일 보상을 7일 고정 아이템 스케줄(STOP→SWITCH→MONO→HEAL→HINT→HINT×2→FLASH, 코인 없음)로 확정
- **친구 그룹 랭킹 구현** (설계 중 "1. 친구 관계" + 랭킹 탭 부분만, 브랜치 `claude/friend-group-ranking`). 시즌제·명예의 전당·힌트 아이템·연속 보상·공유 카드는 이번 범위 밖, 다음 계획에서 이어감
  - DB: `friendships`(요청/수락, `requester_id`·`addressee_id`·`status`, 본인 행만 조회하는 RLS), `friend_code_attempts`(코드 오입력 기록, 직접 접근 불가), `mode_records.flag` 컬럼 추가, `game_configs`에 `friend_request_daily_limit`(20)·`friend_code_fail_limit`(10) (마이그레이션 `add_friendships_schema`)
  - 서버 함수: `send_friend_request`(코드로 요청, 하루 한도·1시간 오입력 한도 확인), `accept_friend_request`, `remove_friend`, `get_friend_group_ranking(mode)`(본인+수락된 친구만, `flag:'fast'` 제외, 다른 랭킹 탭과 동일하게 `best_round>=3`만) — 전부 `authenticated`만 실행 가능 (마이그레이션 `add_friend_functions`, 이후 `friend_ranking_min_round_and_request_race_guard`에서 최소 라운드 필터·동시 요청 경쟁 상태 보완)
  - `sync_game_session`도 같은 마이그레이션에서 `mode_records` upsert에 `flag` 칼럼을 포함하도록 재정의(동작은 그대로, `flag` 저장만 추가) — 안티치트 핵심 함수라 다음에 또 건드릴 일이 있으면 별도 마이그레이션으로 분리 권장
  - 프론트: `src/hooks/useFriends.ts`(친구 목록·대기 요청 조회/요청/수락/삭제), 설정 화면에 친구 코드 입력·요청·수락/거절·삭제 UI, 랭킹 화면에 전체/친구 범위 토글
  - 실제 가입 테스트 중 발견해 같이 고친 버그: 로그인(새로고침 없이)만으로는 `useFriends`가 갱신되지 않아 친구 목록이 계속 비어 보이던 문제(로그인/로그아웃 시 `refreshFriends()` 호출하도록 수정), 친구 랭킹에 3라운드 미만 기록이 섞여 나오던 문제, 친구 요청 거의 동시 전송 시 처리 안 된 예외가 노출될 수 있던 문제, RPC 자체 실패 시 번역 키가 그대로 노출되던 문제
  - 테스트 중 Supabase 대시보드의 "Confirm email"을 임시로 껐다가 테스트 후 다시 켬
  - PR #1(`claude/friend-group-ranking`)로 main 병합·배포 완료
- **랭킹 탭 전환 경쟁 상태 버그 수정** (PR #2, `claude/ranking-race-fix`): 실제 배포 사이트(justrps.com)에서 친구 기능을 직접 확인하던 중 발견. 전체/친구 랭킹 탭을 빠르게 전환하면 먼저 보낸(느린) 요청의 응답이 나중에 도착해 최신 탭 결과를 덮어쓰는 문제 — 친구 0명 계정의 "친구" 탭에 "전체" 탭의 다른 유저 기록이 그대로 보였음(서버 함수 권한 제한은 SQL로 재확인해 정상, 화면 표시만의 문제). `RankingPage.tsx`의 조회 `useEffect`에 취소 플래그 추가로 해결, 네트워크 지연 재현으로 수정 확인 후 main 병합·배포 완료
- **마이그레이션 백필** (브랜치 `claude/backfill-migrations`, main 병합 전): `supabase/migrations/`에 2026-12-09 이전 파일이 전혀 없던 것을 발견. `supabase_migrations.schema_migrations`(원본 그대로 보관됨)에서 2026-12-05 작업 16개를 그대로 복원해 로컬 파일로 남김. 실제 DB는 이미 적용된 내용이라 동작 변화 없음

## 2026-12-09 — 초대 링크(`?ref=`) 1단계 (브랜치 `claude/invite-link`)
설계 문서(`docs/superpowers/specs/2026-12-07-friend-group-ranking-design.md`)의 "초대 링크" 부분만 구현. 공유 카드(다음 판에서 결과 화면에 공유 버튼 추가하는 것)는 이번 범위 밖, 다음 PR에서 이어감.

- **확인 결과(코드 변경 전 보고)**: 추천 코드 보상 로직은 `profiles.referral_code`/`pending_referral_code`/`referred_by` + 트리거 `handle_new_user()` + RPC `claim_referral()`로 이미 살아 있음(이메일 가입만). 설정 화면의 "내 추천 코드"와 "친구 코드 입력"은 같은 `profiles.referral_code` 값 — 친구 코드로 그대로 써도 됨. 반면 **구글·카카오 OAuth 가입은 `signUp({ options: { data } })`를 거치지 않아 추천 코드를 전달할 방법이 없는 구조적 공백**이었음 (이번에 같이 메움). 네이버는 애플 로그인과 같이 다음에 처리하기로 함(이번 범위 제외)
- **DB**: `set_pending_referral(p_code)` 추가 (마이그레이션 `20261209203203_add_set_pending_referral`) — OAuth 로그인 뒤 클라이언트가 localStorage에 남은 추천 코드를 서버에 넘기면 `profiles.pending_referral_code`에 채워 넣음. 가입(`auth.users.created_at`) 24시간 이내 + 아직 추천 미처리(`pending_referral_code is null and referred_by is null`)일 때만 동작 — 오래된 계정이 나중에 링크를 눌러도 아무것도 바뀌지 않음(보상 지급은 그대로 기존 `claim_referral()`이 처리)
- **프론트(`src/App.tsx`)**:
  - 첫 접속 시 `?ref=` 값을 `localStorage['pending_ref_code']`에 저장 + 가입 화면 추천 코드 입력에 자동으로 채워 넣음(마운트 1회 `useEffect`)
  - 구글·카카오 로그인은 리다이렉트로 `?ref=`가 사라지므로, 복귀 후 `fetchUserData`에서 `localStorage`에 남은 값을 `set_pending_referral` RPC로 전달 → 성공 여부와 무관하게 로컬 값은 그 시점에 삭제(이미 쓸모가 끝났으므로)
  - 이메일 가입은 `signUp()` 성공 시점에 바로 `localStorage['pending_ref_code']`를 지움(서버 트리거가 이미 `pending_referral_code`를 받아 둔 뒤라서 로컬 값은 더 필요 없음)
  - 링크만으로는 친구가 되지 않음 — 친구 추가 코드는 그대로 두고 손대지 않음
- **테스트**: `npm run build` 통과, 로컬 dev 서버 + Playwright로 `?ref=xxxxx` 첫 방문 → `localStorage` 저장 및 대문자 변환, `?ref=` 없는 재방문(OAuth 리다이렉트 흉내)에도 값 유지, 회원가입 화면 전환 시 추천 코드 입력창에 자동 채워짐을 확인. 실제 OAuth 전체 흐름과 이메일 가입 완료 테스트는 운영 DB에 실제 계정이 남는 문제로 이번 자동 테스트에서는 생략 — 아래 "테스트 방법" 참고


## 2026-12-11 — 운영 규칙 11개 정리, 1단계 적용(스트릭/보상 팝업)
사용자가 통화로 11개 운영 규칙(출시 순서, 보상 팝업, 스트릭, 오늘의 도전, 친구 탭 주간 리셋, 비회원 플레이, 추천 보상, 이어하기, 광고 제거 상품, 수익화 순서)을 정리해 지시. 코드 조사 결과 1·7·8·9·10·11번은 이미 일치(코드 변경 불필요), 4번(오늘의 도전)·6번(비회원)은 설계가 더 필요해 보류, 2·3·5번만 이번에 결정·적용.

- **보상 팝업 + 스트릭** (브랜치 `claude/daily-streak-reward`): 확인 버튼 하나로 출석+보상 수령을 같이 처리하는 기존 방식은 유지하고, 모르고 앱을 닫았다 다시 들어와도(백그라운드 복귀·탭 재방문) 그날 못 받은 보상 팝업이 다시 뜨게 수정. `App.tsx`에 `visibilitychange` 리스너를 추가해 앱이 다시 보일 때마다 `hasCheckedDailyRef`를 풀고 `fetchUserData`를 재호출(기존엔 세션당 한 번만 체크해서, 받기 전에 백그라운드로 보냈다가 돌아오면 그날 다시 안 뜨는 문제가 있었음)
  - DB: `profiles.login_streak`(연속 출석일) 컬럼 추가, `claim_daily_gift()`가 어제 받았으면 +1, 아니면 1로 리셋하도록 재정의 (마이그레이션 `add_login_streak`). 화면 표시는 아직 안 함 — 숫자만 쌓아 둠(나중에 오늘의 도전·스트릭 보상에서 사용 예정)
  - 참고: `docs/superpowers/specs/2026-12-07-friend-group-ranking-design.md`에 같은 결정("받기 버튼을 눌러야 스트릭 유지, 안 누르고 하루 지나면 리셋")이 이미 적혀 있었음 — 과거에 한 번 정했던 내용과 일치 확인
- **친구 탭 랭킹 주간 리셋 + 지난주 1위 명예의 전당**은 별도 브랜치(`claude/friend-weekly-ranking`)로 진행 — 거기서 기록
- **보류 중**: 4번(오늘의 도전)은 통화로 자세한 규칙을 정했지만 "힌트"·"플래시" 아이템이 아직 코드에 없어 구현 전 추가 설계 필요. 6번(비회원 한 판)은 익명 계정 vs 완전 클라이언트 전용 중 선택 필요

## 2026-12-11 — 친구 탭 랭킹 주간 리셋 + 지난주 1위 명예의 전당 (브랜치 `claude/friend-weekly-ranking`)
통화로 정리한 운영 규칙 11개 중 5번("친구 탭 랭킹은 매주 리셋하고, 지난주 1등 기록은 남겨서 보여 준다")을 구현. 2·3번(보상 팝업·스트릭)은 별도 브랜치 `claude/daily-streak-reward`(PR #5)에서 진행.

- **설계**: 전체 기간 `mode_records` 기준이던 친구 탭 랭킹을 "이번 주(월요일 0시 KST 리셋)" 기준으로 변경. 명예의 전당은 기존 월간 글로벌 `hall_of_fame`(`docs/superpowers/specs/2026-12-07-friend-group-ranking-design.md`)과 달리 친구 그룹이 사람마다 달라서, 조회하는 사람 기준으로 "지난주 1위"를 처음 조회될 때 한 번 계산해 고정 저장하는 방식 채택(별도 전환 배치 없음). 사용자 확인: "일등만"(2·3등은 남기지 않음)
- DB (마이그레이션 `friend_tab_weekly_reset_and_hall_of_fame`):
  - `weekly_records`(user_id, mode, week_start별 최고 기록), `friend_week_champions`(user_id별로 본 "지난주 1위" 스냅샷, 닉네임은 그 시점 값으로 고정) 테이블 추가 — 둘 다 RPC로만 접근(직접 조회 불가)
  - `sync_game_session` 재정의: 기존 `mode_records`(전체기간) upsert 옆에 `weekly_records`(이번 주) upsert 추가 (판정 로직 자체는 변경 없음)
  - `get_friend_group_ranking(mode)`: `mode_records` 대신 `weekly_records` + 이번 주 기준으로 변경 (본인+친구, `flag:'fast'` 제외, `best_round>=3` 조건은 동일)
  - `get_friend_week_champion(mode)` 신규: 지난주(현재 주 - 7일) 친구 그룹 1위를 조회해 `friend_week_champions`에 캐시, 이후 같은 사람이 다시 봐도 같은 결과 반환 (`authenticated`만 실행 가능)
- 프론트: `RankingPage.tsx` 친구 탭에 "지난주 1위" 카드 추가(`get_friend_week_champion` 호출), 지난주 기록이 없으면(친구가 아예 없었거나 아무도 3라운드 이상 못 깬 경우) 표시 안 함. 번역 키 `last_week_champion` 추가
- **검증**: `sync_game_session`을 재정의하기 전에 로컬 플레이로 먼저 확인하기로 했었는데 적용을 먼저 하고 테스트가 빠졌던 부분 — DB에 1회용 테스트 계정을 만들어 `start_game_session`→`sync_game_session('finish')`를 직접 호출해서 확인(1라운드에서 일부러 오답 → `mode_records`·`weekly_records`에 동일하게 `best_round:1, best_time:0.03` 기록, `get_friend_group_ranking`·`get_friend_week_champion`도 에러 없이 동작). 테스트 계정은 확인 후 완전히 삭제
- 빌드(`npm run build`) 확인 완료


## 2026-12-12 — 열린 PR 병합, 1.1.90 배포
대장 확인을 받으며 PR을 하나씩 병합 (merge commit 방식, 병합 즉시 Vercel 운영 배포).

- **#7** 2026-12-09 이전 마이그레이션 16개 파일 복원 (기록용, 동작 변경 없음)
- **#4** 초대 링크 `?ref=` 추천 코드 자동입력 + 구글·카카오 가입자 추천 저장 (DB `set_pending_referral`은 이미 운영에 있었음)
- **#5** 출석 보상 팝업 다시 뜨기 + `login_streak` 쌓기 (DB 이미 적용). 병합 후 #9의 기준 브랜치를 main으로 변경
- **#6** 친구 탭 주간 리셋 + 지난주 1위 카드 (DB 이미 적용)
- **#9** 출석 보상 7일 주기 화면 + 상점 HINT·FLASH 재고 표시. 병합 직전 운영 DB에 마이그레이션 `daily_gift_7day_cycle` 적용(`profiles.item_hint`·`item_flash` 칸, `claim_daily_gift` 7일 주기) → 바로 병합
- 버전: 대장 결정으로 4~6은 그대로 두고 마지막 #9에서 한 번만 1.1.89 → 1.1.90
- **#8 아이템 버튼 재디자인은 보류** (대장 결정 "나중에"). 브랜치 안의 버전이 1.1.90이라, 병합할 때 최신 main을 합치고 다음 번호(1.1.91)로 바꿔야 함
- 병합 전 남은 PR 5개를 차례로 합쳐 본 결과 충돌 없음, `vite build` 통과
- 주의: HINT·FLASH는 출석으로 받기만 하고 아직 게임에서 쓸 수 없음 ("곧 사용 가능" 표시) → 다음 작업인 힌트·플래시 사용 버튼에서 해결
