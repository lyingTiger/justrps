# just RPS — 프로젝트 안내 (Claude용)

가위바위보 순서를 외워서 겨루는 암기력·순발력 웹 게임. 서비스 주소: https://justrps.com

## 기술 스택
- React 18 + TypeScript + Vite 6 + Tailwind 4 (처음에는 Figma Make에서 생성)
- 백엔드: Supabase (프로젝트 `justRPS`, id `fwtggxslfborsyihpjnv`, 리전 ap-northeast-2)
- 배포: Vercel (GitHub `lyingTiger/justRPS`의 main 브랜치에 push하면 자동 배포)
- 광고: Google AdSense (`index.html`), H5 게임 광고 `adBreak`는 `src/utils/ads.ts`로만 호출
  - 전면 광고(`type: 'next'`): 결과 화면 버튼에서 `checkAndShowAd()`가 `ad_frequency`판마다, 광고 제거 기간이면 생략
  - 보상형(`type: 'reward'`): 상점·이어하기·최고 기록 시작. 볼 수 있는 광고가 없으면(승인 전, 앱) 5초 대체 화면 `AdOverlay`로 보상, 중간에 닫으면 보상 없음
  - 애드센스에서 H5 게임 광고가 활성화되지 않으면 구글이 아무 응답도 안 함 → 3초 안에 광고가 시작되지 않으면 "광고 없음"으로 처리 (2026-12-06 실제 사이트에서 무응답 확인)
  - 로컬 개발 서버는 vite 플러그인이 `data-adbreak-test="on"`을 붙여 테스트 광고만 나옴 (실제 사이트에서 광고 자동 클릭·시청 금지)
  - 앱(Capacitor)에서는 웹 광고 안 씀 → 나중에 AdMob

## 실행
```bash
npm i
npm run dev        # http://localhost:5173
```
- `.env`에 `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`가 필요 (양식: `.env.example`, 깃에 올리지 않음)
- 로컬 개발 서버도 **실제 서비스 DB**에 연결됨 → 테스트하면 실제 데이터가 바뀜
- 로컬에서는 구글 테스트 광고("Rewarded ad example")가 나오는 것이 정상

## 주요 파일
- `src/App.tsx` — 화면 전환과 대부분의 상태·로직 (약 1,670줄). 화면 JSX는 `src/screens/`, 일부 로직은 `src/hooks/`로 분리됨
- `src/hooks/` — `useRemoteConfigs`(game_configs 로드 + 실시간 반영), `useLanguage`(lang, `t()`), `useSound`(효과음 로드·재생, 볼륨/음소거), `useVersionCheck`(새 버전 감지), `useRoomParticipants`(방 참가자 실시간), `useIdleLogout`(미활동 자동 로그아웃), `useVisitorStats`(방문자 수), `useSessionKickCheck`(다른 곳 로그인으로 끊긴 접속 감지)
- `src/screens/` — `AuthScreen`(로그인/회원가입), `AppHeader`, `AppFooter`, `LobbyScreen`, `ModeSelectScreen`, `LegalScreen`(약관/개인정보), `MessagePopup`(시스템 팝업). 상태는 없고 App에서 props로 받음
- `src/types.ts` — 공용 타입 (`TFunction`, `View`, `UserItems`, `MsgPopupState`, `RemoteConfigs` 등)
- `src/GameEngine.tsx` — 혼자 하기 게임 로직
- `src/MultiGameEngine.tsx`, `src/WaitingRoom.tsx`, `src/MultiplayPage.tsx` — 멀티플레이 (로비, 대기실, 게임)
- `src/ResultModal.tsx` — 혼자 하기 결과 화면. `checkAndShowAd()`(N판마다 광고)도 여기에 있음
- `src/MultiResultModal.tsx` — 멀티 결과 화면 (`checkAndShowAd` 재사용)
- `src/ShopPage.tsx`, `RankingPage.tsx`, `SettingsPage.tsx`, `TutorialPage.tsx`, `InfoPage.tsx`
- `src/constants/translations.ts` — 한국어/영어 문구
- `src/supabaseClient.ts` — Supabase 클라이언트
- `src/app/components/ui/*` — shadcn/ui 컴포넌트 (Figma Make가 자동 생성, 대부분 사용 안 함)

## Supabase 구조
- 테이블: `profiles`(코인, 아이템, play_count 등), `rooms`, `room_participants`, `room_bans`, `game_records`, `game_logs`, `mode_records`, `game_saves`, `game_configs`(원격 설정, 예: ad_frequency), `site_stats`, `visitor_logs`
- RPC: `increment_play_count(user_id)` → 광고 빈도 계산용 (본인 것만), `update_multiplay_result`, `get_user_stats`, `increment_visitor` 등
- 코인·아이템·기록 서버 함수 (2026-12-05, 전부 SECURITY DEFINER, 본인 계정만, 금액은 `game_configs`에서 읽음 → 내부 함수 `_cfg`)
  - `ensure_profile`, `claim_daily_gift`, `save_session_rewards`(예전 함수, 클라이언트 실행 불가), `spend_coins('continue'|'play_from_best'|'load_save')`, `save_game`, `claim_ad_reward(type)`(쿨타임 서버 확인), `update_best_score`(더 좋은 기록만 저장, 신기록이면 true, 클라이언트 실행 불가 — 서버 함수 안에서만)
  - 가입 선물: auth 트리거 `on_auth_user_created` → `handle_new_user()`가 프로필 생성 시 지급
- 추천인 보상: `profiles.referral_code`(6자리 고유 코드, 설정 화면에 표시). 가입 때 입력한 코드는 `pending_referral_code`에 보관 → 메일 인증 후 첫 로그인에서 `claim_referral()`이 양쪽에 지급 (1번만, 자기 추천 불가, 추천인은 `referral_max_per_user`명까지). 금액은 `referral_bonus_coins`, `referral_bonus_items`
- 혼자 하기 검증 (2026-12-05): 시작 시 `start_game_session(mode, 'new'|'best'|'load')`이 시드 발급(`game_sessions` 테이블) → 클라이언트는 `src/utils/gameSeed.ts`로 같은 순서 생성 → 게임오버·저장·종료 때 입력 기록(`[{r, t, a:[...]}]`)을 `sync_game_session(id, events, 'record'|'save'|'finish')`으로 보내면 서버가 처음부터 다시 판정해서 기록·저장·보상 처리
  - 거부(`flag = 'rejected:이유'`): 라운드 순서, 남는 입력, 이어하기 초과, 한 번에 `min_answer_sec`(0.08초) 미만, 게임 시간이 실제 시간보다 김
  - 의심 표시(`flag = 'fast'`): 평균 `flag_answer_sec`(0.2초)보다 빠름. 확인: `select * from game_sessions where flag is not null order by started_at desc`
  - 게임 코인 하루 상한 `daily_coin_cap`(1000, 한국 시간 자정 초기화, 혼자·멀티 모두 포함). 게임 방법 화면 4단계에 안내
- 회원 탈퇴: `delete_my_account()` (방 나가기, 기록 삭제, auth 계정 삭제)
- `room_participants` 트리거는 `tr_room_participants_change` 하나 (AFTER INSERT OR DELETE → 함수 `handle_room_participants_change()`, SECURITY DEFINER)
  - 인원수(`rooms.current_players`) 갱신, 남은 인원 0명이면 방 삭제, 방장(`creator_id`)이 나가면 `joined_at`이 가장 이른 참가자에게 위임
  - 클라이언트는 `rooms`를 직접 지우지 않음 (`room_participants`는 ON DELETE CASCADE)
- 코인·아이템·기록은 **서버 함수로만** 바뀜 (`profiles`·`mode_records` 직접 쓰기 불가)
- `room_participants` 수정·삭제 권한: **본인 행만**. 추가·강퇴·다른 참가자 행을 바꾸는 일은 서버 함수로만
  - `use_item(p_room_id, p_item_type)`: 같은 방·아이템전 확인 → 아이템 1개 차감 → 1등이면 나머지 전원, 아니면 1등에게 `effect_type` 기록. 상대가 없으면 공격 아이템은 차감 안 함(`used: false`)
  - `mark_player_left(p_room_id, p_user_id)`: 게임 중 연결이 끊긴 참가자를 방장만 탈락 처리
- 보안 (2026-12-05): 코인·아이템·방문 함수(`add_coins_batch`, `update_user_items`, `increment_visitor`)는 본인 계정만 변경 가능. 데이터를 바꾸는 함수는 `anon` 실행 불가 (`authenticated`만)
- `game_configs.auto_logout_limit` = 1800000 (30분 미활동 시 자동 로그아웃)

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

## 알려진 문제
- 시드를 알면 봇으로 정답을 누를 수 있어 자동 입력 자체는 막을 수 없음 → 의심 기록 확인으로 대응

## 다음 할 일
- [ ] (선택) 나머지 상태·로직을 훅으로 나누기: `useAuth`/`useUserData`, `useGameSession`(높음, 서로 얽혀 있음)

## 개발 서버
- `.claude/launch.json`에 `dev` 설정 있음 (`npm run dev`, 5173 포트가 사용 중이면 다른 포트로 열림)

## 작업 원칙
- DB 변경과 push는 실제 서비스에 바로 반영되므로 사용자에게 먼저 확인받고 진행
- 커밋 메시지는 한국어로

## 작업 규칙 (2026-12-09)

### 대화
- 답변과 커밋 메시지는 한국어로 한다.
- 질문을 받으면 먼저 어떻게 할지 정리해서 답하고, 사용자가 확정한 뒤에 코드를 고친다.
- 사용자가 순서만 정한 답(예: "1 > 2 > 3")은 진행 지시가 아니다. "진행할까요?"라고 따로 묻는다.
- 사용자가 정해야 할 것(데이터 확인, 정책 결정 등)이 있으면 작업을 시작하기 전에 먼저 말한다.
- 작업을 제안할 때 Supabase 서버 부하를 5단계(아주 가벼움 / 가벼움 / 보통 / 높음 / 아주 높음)로 알린다. 만들 때의 부하와 완성 후 쓸 때의 부하를 나눠서 말한다.
- 터미널 명령 코드 블록에는 줄 번호를 붙이지 않는다.
- 주제 묶음이 끝나면 docs/history.md를 갱신하고, 새 세션(/clear 또는 새 세션)으로 넘어가자고 제안한다.

### Git · 배포
- main에 직접 push하지 않는다. main push는 곧바로 Vercel 운영 배포다. 작업마다 새 브랜치를 만들어 push하고, 병합은 사용자가 확인한 뒤에 한다.
- 커밋 작성자는 2Hsoft <wankim0916@gmail.com>. 예전 커밋 기록은 고치지 않는다.
- 의도하지 않은 변경(예: npm install로 바뀐 package-lock.json)은 커밋하기 전에 알린다.

### DB (Supabase 운영 DB, 실제 유저 있음)
- 테이블·함수 변경은 적용 전에 SQL을 먼저 보여 주고, 확인을 받은 뒤 적용한다.
- 적용한 SQL은 supabase/migrations/에 파일로도 남긴다.
- 코인·아이템·기록 변경은 SECURITY DEFINER 서버 함수로만 하고, 실행 권한은 authenticated만 준다 (anon 불가).

### 설계 · 인수인계
- 설계 결정은 docs/의 설계 문서를 기준으로 따른다.
- 작업 기록과 인수인계는 docs/history.md에 남긴다. 새 세션은 CLAUDE.md → docs/history.md 순서로 읽고 시작한다.

### 모델
- 가벼운 모델로 충분한 일(파일 찾기, 단순 검색, 요약 등)은 서브에이전트를 쓸 때 가벼운 모델로 알아서 처리한다.
- 메인 모델을 바꾸는 게 나으면 짧게 제안한다.

### 토큰 절약
- 오래 걸리는 작업(빌드, 테스트, 서버, 스크립트)은 백그라운드로 실행하고, 끝날 때까지 반복해서 상태를 확인하지 않는다.
- 상태 확인이 꼭 필요하면 1분 이상 간격을 두고, 5번 확인해도 끝나지 않으면 멈추고 보고한다.
- 완료 여부는 로그 전체를 뒤지지 말고, 결과 파일이나 종료 코드로 한 번만 확인한다.
- 코드 검색은 bash의 grep 대신 내장 Grep·Glob 도구를 쓴다.
- 비슷한 검색은 한 패턴으로 묶는다 (예: `foo|bar|baz`). 같은 검색은 반복하지 않고 이미 찾은 결과를 다시 쓴다.
- 검색 결과가 너무 많으면 경로나 파일 형식으로 범위를 좁힌다.
- 긴 출력은 head·tail로 필요한 부분만 본다.
