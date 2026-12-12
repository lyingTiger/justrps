-- 어느 방에든 들어가 있으면 모든 방의 모든 참가자 행을 수정할 수 있던 정책 제거
-- (공격 효과는 use_item, 이탈 처리는 mark_player_left 서버 함수가 담당)
drop policy if exists "Allow users to update effects in the same room" on public.room_participants;
