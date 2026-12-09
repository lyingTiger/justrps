create or replace function public.handle_room_participants_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    target_id uuid;
    p_count integer;
begin
    if tg_op = 'DELETE' then
        target_id := old.room_id;
    else
        target_id := new.room_id;
    end if;

    select count(*) into p_count
    from public.room_participants
    where room_id = target_id;

    -- 남은 인원이 없으면 방 삭제
    if p_count = 0 then
        delete from public.rooms where id = target_id;
        return null;
    end if;

    -- 인원수 동기화
    update public.rooms set current_players = p_count where id = target_id;

    -- 방장이 나갔으면 가장 먼저 들어온 참가자에게 위임
    if tg_op = 'DELETE' then
        update public.rooms
        set creator_id = (
            select user_id from public.room_participants
            where room_id = target_id
            order by joined_at asc
            limit 1
        )
        where id = target_id and creator_id = old.user_id;
    end if;

    return null;
end;
$$;

drop trigger if exists tr_handle_exit on public.room_participants;
drop trigger if exists tr_sync_and_clean_rooms on public.room_participants;
drop trigger if exists tr_update_room_stats on public.room_participants;
drop trigger if exists trigger_update_room_info on public.room_participants;

create trigger tr_room_participants_change
after insert or delete on public.room_participants
for each row execute function public.handle_room_participants_change();

drop function if exists public.handle_participant_leave();
drop function if exists public.handle_participant_exit();
drop function if exists public.sync_and_clean_rooms();
drop function if exists public.update_room_stats();
drop function if exists public.update_room_info();
