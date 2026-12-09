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

