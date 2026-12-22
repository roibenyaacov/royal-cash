DO $$ BEGIN
  IF (SELECT md5 FROM public.zz_fingerprint) IS DISTINCT FROM (SELECT md5(string_agg(r, '|' ORDER BY r)) FROM (
    SELECT to_jsonb(x)::text r FROM public.games x UNION ALL SELECT to_jsonb(x)::text FROM public.game_players x
    UNION ALL SELECT to_jsonb(x)::text FROM public.buy_ins x UNION ALL SELECT to_jsonb(x)::text FROM public.cash_outs x
    UNION ALL SELECT to_jsonb(x)::text FROM public.game_results x UNION ALL SELECT to_jsonb(x)::text FROM public.settlements x
    UNION ALL SELECT to_jsonb(x)::text FROM public.player_group_stats x UNION ALL SELECT to_jsonb(x)::text FROM public.groups x) s) THEN
    RAISE EXCEPTION 'FAILED: 041 changed existing cash data';
  END IF;
END $$;
-- The app as it is today: a signed-in member keeps running the open game,
-- closes it, then reopens and deletes the finished one.
SET ROLE authenticated; SET request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000f1';
DO $$
DECLARE g UUID := '00000000-0000-0000-0000-0000000000f6'; a UUID := '00000000-0000-0000-0000-0000000000f3'; n INT;
BEGIN
  INSERT INTO public.buy_ins(game_id, player_id, amount) VALUES (g, a, 70);
  DELETE FROM public.buy_ins WHERE game_id = g AND amount = 70; GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'FAILED: cash buy-in delete'; END IF;
  UPDATE public.game_players SET seat_order = 2, is_manager = true WHERE game_id = g AND player_id = a;
  UPDATE public.games SET name = 'renamed', default_buy_in = 60 WHERE id = g;
  IF public.close_game_atomic(g, '[]', '[]', '[]')->>'success' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'FAILED: cash close'; END IF;
  IF public.reopen_game_atomic('00000000-0000-0000-0000-0000000000f5')->>'success' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'FAILED: cash reopen'; END IF;
  DELETE FROM public.games WHERE group_id = '00000000-0000-0000-0000-0000000000f2'; GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 2 THEN RAISE EXCEPTION 'FAILED: cash delete'; END IF;
END $$;
RESET ROLE;
DROP TABLE public.zz_fingerprint;
