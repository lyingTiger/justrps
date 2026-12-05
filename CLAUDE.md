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

## 알려진 문제
- 멀티 얼음(스톱) 효과음 `playIceSound`(`src/hooks/useSound.ts`)가 없는 경로 `/sounds/beepbeep.mp3`를 재생하려 해서 소리가 안 남 (실제 폴더는 `public/sound/`). 음소거·볼륨 설정도 무시함. 어떤 소리를 쓸지(`beepbeep.mp3` / `item_stop.mp3`) 정한 뒤 고칠 것

## 다음 할 일
- [ ] (선택) 나머지 상태·로직을 훅으로 나누기: `useRoomParticipants`(중간), `useAuth`/`useUserData`, `useGameSession`(높음, 서로 얽혀 있음)

## 개발 서버
- `.claude/launch.json`에 `dev` 설정 있음 (`npm run dev`, 5173 포트가 사용 중이면 다른 포트로 열림)

## 작업 원칙
- DB 변경과 push는 실제 서비스에 바로 반영되므로 사용자에게 먼저 확인받고 진행
- 커밋 메시지는 한국어로
