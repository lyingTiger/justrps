create or replace function public.get_friend_group_ranking(p_mode text)
returns table(user_id uuid, display_name text, best_round int, best_time double precision, is_me boolean)
language plpgsql security definer set search_path to ''
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if p_mode not in ('WIN MODE','DRAW MODE','LOSE MODE','SHUFFLE MODE','EXPERT MODE') then
    raise exception 'unknown mode %', p_mode;
  end if;

  return query
  select m.user_id, p.display_name, m.best_round, m.best_time, (m.user_id = v_uid)
  from public.mode_records m
  join public.profiles p on p.id = m.user_id
  where m.mode = p_mode
    and coalesce(m.flag, '') <> 'fast'
    and m.best_round >= 3
    and (
      m.user_id = v_uid
      or exists (
        select 1 from public.friendships f
        where f.status = 'accepted'
          and ((f.requester_id = v_uid and f.addressee_id = m.user_id)
            or (f.addressee_id = v_uid and f.requester_id = m.user_id))
      )
    )
  order by m.best_round desc, m.best_time asc;
end;
$$;

revoke all on function public.get_friend_group_ranking(text) from public, anon;
grant execute on function public.get_friend_group_ranking(text) to authenticated;

create or replace function public.send_friend_request(p_code text)
returns json
language plpgsql security definer set search_path to ''
as $$
declare
  v_uid uuid := auth.uid();
  v_target uuid;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_sent_today int;
  v_daily_limit int := public._cfg('friend_request_daily_limit', 20)::int;
  v_fail_limit int := public._cfg('friend_code_fail_limit', 10)::int;
  v_recent_fails int;
  v_code text := upper(trim(p_code));
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if v_code = '' then return json_build_object('ok', false, 'reason', 'empty'); end if;

  select count(*) into v_recent_fails from public.friend_code_attempts
   where user_id = v_uid and attempted_at > now() - interval '1 hour';
  if v_recent_fails >= v_fail_limit then
    return json_build_object('ok', false, 'reason', 'too_many_fails');
  end if;

  select id into v_target from public.profiles where referral_code = v_code;
  if v_target is null then
    insert into public.friend_code_attempts (user_id) values (v_uid);
    return json_build_object('ok', false, 'reason', 'not_found');
  end if;
  if v_target = v_uid then
    return json_build_object('ok', false, 'reason', 'self');
  end if;

  if exists (
    select 1 from public.friendships
    where (requester_id = v_uid and addressee_id = v_target)
       or (requester_id = v_target and addressee_id = v_uid)
  ) then
    return json_build_object('ok', false, 'reason', 'already_exists');
  end if;

  select count(*) into v_sent_today from public.friendships
   where requester_id = v_uid and (created_at at time zone 'Asia/Seoul')::date = v_today;
  if v_sent_today >= v_daily_limit then
    return json_build_object('ok', false, 'reason', 'daily_limit');
  end if;

  begin
    insert into public.friendships (requester_id, addressee_id, status)
    values (v_uid, v_target, 'pending');
  exception when unique_violation then
    return json_build_object('ok', false, 'reason', 'already_exists');
  end;

  return json_build_object('ok', true);
end;
$$;

revoke all on function public.send_friend_request(text) from public, anon;
grant execute on function public.send_friend_request(text) to authenticated;
