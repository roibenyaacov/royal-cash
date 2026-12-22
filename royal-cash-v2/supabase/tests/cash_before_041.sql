-- A finished cash game and one still running, then a fingerprint of all of it.
INSERT INTO auth.users(id, email) VALUES ('00000000-0000-0000-0000-0000000000f1', 'cash@x');
INSERT INTO public.profiles(id, full_name) VALUES ('00000000-0000-0000-0000-0000000000f1', 'c') ON CONFLICT DO NOTHING;
INSERT INTO public.groups(id, name, owner_id) VALUES ('00000000-0000-0000-0000-0000000000f2', 'Cash', '00000000-0000-0000-0000-0000000000f1');
INSERT INTO public.group_members(group_id, user_id, role) VALUES ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000f1', 'owner') ON CONFLICT DO NOTHING;
INSERT INTO public.players(id, group_id, display_name) VALUES
  ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000f2', 'A'),
  ('00000000-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-0000000000f2', 'B');
INSERT INTO public.games(id, group_id, name, default_buy_in, created_by)
  SELECT id, '00000000-0000-0000-0000-0000000000f2', 'g', 50, '00000000-0000-0000-0000-0000000000f1'
  FROM unnest(ARRAY['00000000-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-0000000000f6']::uuid[]) id;
INSERT INTO public.game_players(game_id, player_id) SELECT g.id, p.id FROM public.games g, public.players p;
INSERT INTO public.buy_ins(game_id, player_id, amount) SELECT game_id, player_id, 50 FROM public.game_players;
SET request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000f1';
SELECT public.close_game_atomic('00000000-0000-0000-0000-0000000000f5',
  '[{"player_id":"00000000-0000-0000-0000-0000000000f3","amount":100},{"player_id":"00000000-0000-0000-0000-0000000000f4","amount":0}]',
  '[{"player_id":"00000000-0000-0000-0000-0000000000f3","total_buy_in":50,"cash_out":100,"game_net":50,"expense_credit":0,"expense_debt":0,"final_balance":50},{"player_id":"00000000-0000-0000-0000-0000000000f4","total_buy_in":50,"cash_out":0,"game_net":-50,"expense_credit":0,"expense_debt":0,"final_balance":-50}]',
  '[{"from_player_id":"00000000-0000-0000-0000-0000000000f4","to_player_id":"00000000-0000-0000-0000-0000000000f3","amount":50}]') \g /dev/null
SELECT public.finalize_game_with_stats('00000000-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-0000000000f2') \g /dev/null
CREATE TABLE public.zz_fingerprint AS SELECT md5(string_agg(r, '|' ORDER BY r)) FROM (
    SELECT to_jsonb(x)::text r FROM public.games x UNION ALL SELECT to_jsonb(x)::text FROM public.game_players x
    UNION ALL SELECT to_jsonb(x)::text FROM public.buy_ins x UNION ALL SELECT to_jsonb(x)::text FROM public.cash_outs x
    UNION ALL SELECT to_jsonb(x)::text FROM public.game_results x UNION ALL SELECT to_jsonb(x)::text FROM public.settlements x
    UNION ALL SELECT to_jsonb(x)::text FROM public.player_group_stats x UNION ALL SELECT to_jsonb(x)::text FROM public.groups x) s;
