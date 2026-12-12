revoke execute on function public.update_best_score(integer, double precision, text) from public, anon, authenticated;
revoke execute on function public.save_game(text, integer, double precision) from public, anon, authenticated;
drop policy if exists "Users can insert own game logs" on public.game_logs;
revoke insert, update, delete on public.game_logs from anon, authenticated;
