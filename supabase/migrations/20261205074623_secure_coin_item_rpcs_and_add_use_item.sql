-- 1) 코인/아이템/방문 함수: 본인 계정만 변경 가능
create or replace function public.add_coins_batch(row_id uuid, amount integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or row_id is distinct from auth.uid() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.profiles set coins = coins + amount where id = row_id;
end;
$$;

create or replace function public.update_user_items(target_user_id uuid, stop_inc integer, switch_inc integer, color_inc integer, heal_inc integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or target_user_id is distinct from auth.uid() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.profiles
  set item_stop = item_stop + stop_inc,
      item_switch = item_switch + switch_inc,
      item_color = item_color + color_inc,
      item_heal = item_heal + heal_inc
  where id = target_user_id;
end;
$$;

create or replace function public.increment_visitor(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_last_visit date;
begin
  if auth.uid() is null or target_user_id is distinct from auth.uid() then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select last_visit_date into v_last_visit from public.profiles where id = target_user_id;

  -- 오늘 처음 방문한 경우에만 통계 증가
  if v_last_visit is null or v_last_visit < current_date then
    update public.site_stats
    set today_count = case when last_reset_date < current_date then 1 else today_count + 1 end,
        total_count = total_count + 1,
        last_reset_date = current_date
    where id = 'global';

    update public.profiles set last_visit_date = current_date where id = target_user_id;
  end if;
end;
$$;

-- 2) 아이템 사용 (차감 + 공격 대상 선정 + 효과 기록)을 서버에서 한 번에
create or replace function public.use_item(p_room_id uuid, p_item_type text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_leader uuid;
  v_others integer;
  v_targets integer := 0;
begin
  if v_uid is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_item_type not in ('stop', 'switch', 'color', 'heal') then
    raise exception 'invalid item type';
  end if;
  if not exists (select 1 from public.room_participants where room_id = p_room_id and user_id = v_uid) then
    raise exception 'not in room' using errcode = '42501';
  end if;
  if not exists (select 1 from public.rooms where id = p_room_id and is_item_mode) then
    raise exception 'not an item room';
  end if;

  select count(*) into v_others
  from public.room_participants where room_id = p_room_id and user_id <> v_uid;

  -- 공격할 상대가 없으면 차감하지 않음 (기존 동작과 동일)
  if p_item_type <> 'heal' and v_others = 0 then
    return json_build_object('used', false, 'targets', 0);
  end if;

  -- 아이템 1개 차감 (보유 수량이 있을 때만)
  update public.profiles
  set item_stop   = item_stop   - case when p_item_type = 'stop'   then 1 else 0 end,
      item_switch = item_switch - case when p_item_type = 'switch' then 1 else 0 end,
      item_color  = item_color  - case when p_item_type = 'color'  then 1 else 0 end,
      item_heal   = item_heal   - case when p_item_type = 'heal'   then 1 else 0 end
  where id = v_uid
    and case p_item_type
          when 'stop' then item_stop
          when 'switch' then item_switch
          when 'color' then item_color
          else item_heal
        end > 0;
  if not found then
    raise exception 'no item left';
  end if;

  if p_item_type = 'heal' then
    return json_build_object('used', true, 'targets', 0);
  end if;

  -- 1등(가장 높은 라운드) 찾기
  select user_id into v_leader
  from public.room_participants
  where room_id = p_room_id
  order by coalesce(current_round, 0) desc, joined_at asc
  limit 1;

  if v_leader = v_uid then
    -- 1등의 광역 공격: 나를 뺀 모두
    update public.room_participants
    set effect_type = p_item_type, effect_at = now()
    where room_id = p_room_id and user_id <> v_uid;
  else
    -- 추격자의 저격: 1등만
    update public.room_participants
    set effect_type = p_item_type, effect_at = now()
    where room_id = p_room_id and user_id = v_leader;
  end if;
  get diagnostics v_targets = row_count;

  return json_build_object('used', true, 'targets', v_targets);
end;
$$;

-- 3) 로그인하지 않은 사용자(anon)의 실행 권한 회수
revoke execute on function public.add_coins_batch(uuid, integer) from public, anon;
revoke execute on function public.update_user_items(uuid, integer, integer, integer, integer) from public, anon;
revoke execute on function public.increment_visitor(uuid) from public, anon;
revoke execute on function public.increment_visitor() from public, anon;
revoke execute on function public.increment_coin(integer) from public, anon;
revoke execute on function public.increment_play_count(uuid) from public, anon;
revoke execute on function public.update_multiplay_result(uuid, integer, integer) from public, anon;
revoke execute on function public.update_best_score(integer, text) from public, anon;
revoke execute on function public.update_best_score(integer, double precision, text) from public, anon;
revoke execute on function public.use_item(uuid, text) from public, anon;

grant execute on function public.add_coins_batch(uuid, integer) to authenticated;
grant execute on function public.update_user_items(uuid, integer, integer, integer, integer) to authenticated;
grant execute on function public.increment_visitor(uuid) to authenticated;
grant execute on function public.increment_coin(integer) to authenticated;
grant execute on function public.increment_play_count(uuid) to authenticated;
grant execute on function public.update_multiplay_result(uuid, integer, integer) to authenticated;
grant execute on function public.update_best_score(integer, text) to authenticated;
grant execute on function public.update_best_score(integer, double precision, text) to authenticated;
grant execute on function public.use_item(uuid, text) to authenticated;
