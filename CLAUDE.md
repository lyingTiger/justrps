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
- `src/App.tsx` — 화면 전환과 대부분의 상태 (약 100KB, 매우 큼)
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
- `room_participants`의 DELETE/INSERT 트리거가 **중복으로 4개** 걸려 있음 (2026-12-05에 `on_participant_leave` 삭제 후): `tr_handle_exit`, `tr_sync_and_clean_rooms`, `tr_update_room_stats`, `trigger_update_room_info` → 하나로 정리할 필요가 있음

## 해결된 문제 (2026-12-05)
- **방 나가기 실패 / 빈 방이 로비에 남음**: 트리거 `on_participant_leave`(함수 `handle_participant_leave()`)가 없는 칼럼 `rooms.created_by`를 참조해서 `room_participants` DELETE가 400 에러로 취소되던 문제
  - 마이그레이션 `drop_on_participant_leave_trigger`로 트리거 삭제 (빈 방 삭제와 방장 위임은 남은 트리거가 처리)
  - 남아 있던 빈 방 "01", "claudett" 정리 완료
  - 이후 `created_by` 에러 없음. 로컬에서 방 만들기 → 한 판 → 나가기 테스트 정상 (방, 참가자 기록 모두 삭제됨)
  - 함수 `handle_participant_leave()`는 DB에 남아 있음 (쓰이지 않음, 아래 7번 때 함께 삭제)
- 광고 로직(`checkAndShowAd`): 2026-02-28에 작성, 2026-12-05에 로컬 테스트 후 커밋

## 다음 할 일
- [ ] 7. `room_participants`의 중복 트리거 4개를 하나로 정리 (+ 안 쓰는 함수 `handle_participant_leave()` 삭제)
- [ ] 8. `App.tsx`(100KB)를 화면별 파일로 나누기

## 개발 서버
- `.claude/launch.json`에 `dev` 설정 있음 (`npm run dev`, 5173 포트가 사용 중이면 다른 포트로 열림)

## 작업 원칙
- DB 변경과 push는 실제 서비스에 바로 반영되므로 사용자에게 먼저 확인받고 진행
- 커밋 메시지는 한국어로
