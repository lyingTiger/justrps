-- 게임 중 연결이 끊긴 참가자를 방장이 탈락 처리 (방장만, 같은 방 참가자에게만)
create or replace function public.mark_player_left(p_room_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.rooms where id = p_room_id and creator_id = auth.uid()) then
    raise exception 'only host' using errcode = '42501';
  end if;

  update public.room_participants
  set is_dead = true, is_cleared = false, current_round = 1, play_time = 0
  where room_id = p_room_id and user_id = p_user_id;
end;
$$;

revoke execute on function public.mark_player_left(uuid, uuid) from public, anon;
grant execute on function public.mark_player_left(uuid, uuid) to authenticated;
