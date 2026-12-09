CREATE OR REPLACE FUNCTION public.get_user_stats(target_user_id uuid)
 RETURNS TABLE(total_games bigint, best_rank bigint, best_mode text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
    -- 순위는 랭킹 화면과 같은 기준: 3라운드 이상 기록만
    RETURN QUERY
    SELECT
        (SELECT COUNT(*) FROM public.game_logs WHERE user_id = target_user_id),
        (SELECT MIN(rank) FROM (
            SELECT mode, user_id, RANK() OVER(PARTITION BY mode ORDER BY best_round DESC, best_time ASC) as rank
            FROM public.mode_records WHERE best_round >= 3
        ) r WHERE r.user_id = target_user_id),
        (SELECT mode FROM public.mode_records WHERE user_id = target_user_id AND best_round >= 3 ORDER BY best_round DESC, best_time ASC LIMIT 1);
END;
$function$;
