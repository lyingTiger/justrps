# just RPS — 프로젝트 안내 (Claude용)

가위바위보 순서를 외워서 겨루는 암기력·순발력 웹 게임. 서비스 주소: https://justrps.com

## 기술 스택
- React 18 + TypeScript + Vite 6 + Tailwind 4 (처음에는 Figma Make에서 생성)
- 백엔드: Supabase (프로젝트 `justRPS`, id `fwtggxslfborsyihpjnv`, 리전 ap-northeast-2)
- 배포: Vercel (GitHub `lyingTiger/justRPS`의 main 브랜치에 push하면 자동 배포)
- 광고: Google AdSense (`index.html`), 보상형 광고는 `adBreak`(H5 Games Ads)

## 실행
```bash
npm i
npm run dev        # http://localhost:5173
```
- `.env`에 `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`가 필요 (양식: `.env.example`, 깃에 올리지 않음)
- 로컬 개발 서버도 **실제 서비스 DB**에 연결됨 → 테스트하면 실제 데이터가 바뀜
- 로컬에서는 `adBreak`가 없어서 광고 없이 바로 넘어가는 것이 정상

## 주요 파일
- `src/App.tsx` — 화면 전환과 대부분의 상태·로직 (약 1,780줄). 화면 JSX는 `src/screens/`, 일부 로직은 `src/hooks/`로 분리됨
- `src/hooks/` — `useRemoteConfigs`(game_configs 로드 + 실시간 반영), `useLanguage`(lang, `t()`), `useSound`(효과음 로드·재생, 볼륨/음소거)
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
- RPC: `increment_play_count(user_id)` → 광고 빈도 계산용 (정상 동작), `add_coins_batch`, `update_user_items`, `update_best_score`, `update_multiplay_result`, `get_user_stats`, `handle_referral_bonus`, `increment_visitor` 등
- `room_participants` 트리거는 `tr_room_participants_change` 하나 (AFTER INSERT OR DELETE → 함수 `handle_room_participants_change()`, SECURITY DEFINER)
  - 인원수(`rooms.current_players`) 갱신, 남은 인원 0명이면 방 삭제, 방장(`creator_id`)이 나가면 `joined_at`이 가장 이른 참가자에게 위임
  - 클라이언트도 마지막 사람이 나갈 때 `rooms`를 직접 DELETE함 (`room_participants`는 ON DELETE CASCADE)
- `room_participants` 수정 권한: **본인 행만**. 다른 참가자 행을 바꾸는 일은 서버 함수로만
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

## 알려진 문제
- **추천인 보상이 동작하지 않음**: 이메일 가입은 메일 인증 전이라 `signUp` 직후 로그인 상태가 아님 → `handle_referral_bonus`(SECURITY INVOKER)의 지급 UPDATE가 RLS에 막힘. 추천인 쪽은 로그인해도 남의 행이라 막힘. 또 로그인한 사용자가 이 함수를 직접 불러 자기 코인을 마음대로 늘릴 수 있음(금액을 인자로 받음). 지급 시점·방식을 정해서 서버에서 처리하도록 다시 만들어야 함
- **자기 계정 조작 가능 (보안 2단계, 선택)**: `profiles` UPDATE 정책이 본인 행의 모든 칸을 허용해서 자기 코인·아이템·전적을 직접 바꿀 수 있음. `mode_records`도 본인 기록 직접 쓰기 가능. 코인 흐름을 서버 함수로 옮기고 칼럼 권한을 제한해야 함 (게임 진행이 클라이언트라 점수 조작은 완전히 막을 수 없음)
- 멀티 얼음(스톱) 효과음 `playIceSound`(`src/hooks/useSound.ts`)가 없는 경로 `/sounds/beepbeep.mp3`를 재생하려 해서 소리가 안 남 (실제 폴더는 `public/sound/`). 음소거·볼륨 설정도 무시함. 어떤 소리를 쓸지(`beepbeep.mp3` / `item_stop.mp3`) 정한 뒤 고칠 것

## 다음 할 일
- [ ] (선택) 나머지 상태·로직을 훅으로 나누기: `useRoomParticipants`(중간), `useAuth`/`useUserData`, `useGameSession`(높음, 서로 얽혀 있음)

## 개발 서버
- `.claude/launch.json`에 `dev` 설정 있음 (`npm run dev`, 5173 포트가 사용 중이면 다른 포트로 열림)

## 작업 원칙
- DB 변경과 push는 실제 서비스에 바로 반영되므로 사용자에게 먼저 확인받고 진행
- 커밋 메시지는 한국어로
