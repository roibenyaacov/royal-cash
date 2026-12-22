-- One settlement for the evening (migration 042). Runs after tournaments.test.sql.
\o /dev/null
RESET ROLE;
CREATE FUNCTION test.g(n INT) RETURNS UUID LANGUAGE sql IMMUTABLE AS $$ SELECT ('00000000-0000-0000-0000-0000000004' || lpad(n::text, 2, '0'))::uuid $$;
-- A closed cash game where each player's result is given, with its own transfer.
CREATE FUNCTION test.closed(n INT, day DATE, a INT, b INT, cur TEXT DEFAULT 'ILS') RETURNS VOID LANGUAGE plpgsql AS $$ BEGIN
  INSERT INTO public.games(id, group_id, name, default_buy_in, date, currency, created_by)
    VALUES (test.g(n), '00000000-0000-0000-0000-0000000000a1', 'c'||n, 50, day, cur, '00000000-0000-0000-0000-000000000002');
  PERFORM public.close_game_atomic(test.g(n), '[]', jsonb_build_array(
      jsonb_build_object('player_id', test.p(a), 'total_buy_in', 100, 'cash_out', 0, 'game_net', -100, 'expense_credit', 0, 'expense_debt', 0, 'final_balance', -100),
      jsonb_build_object('player_id', test.p(b), 'total_buy_in', 100, 'cash_out', 200, 'game_net', 100, 'expense_credit', 0, 'expense_debt', 0, 'final_balance', 100)),
    jsonb_build_array(jsonb_build_object('from_player_id', test.p(a), 'to_player_id', test.p(b), 'amount', 100)));
END $$;
CREATE FUNCTION test.settle(ns INT[], f INT, t INT, amount INT) RETURNS JSONB LANGUAGE sql AS $$
  SELECT public.settle_evening(test.g(ns[1]), ARRAY(SELECT test.g(n) FROM unnest(ns) n),
    jsonb_build_array(jsonb_build_object('from_player_id', test.p(f), 'to_player_id', test.p(t), 'amount', amount))) $$;
CREATE FUNCTION test.owed() RETURNS TEXT LANGUAGE sql AS $$
  SELECT string_agg(right(game_id::text, 1) || ':' || right(from_player_id::text, 1) || '>' || right(to_player_id::text, 1) || '=' || amount, ' ' ORDER BY game_id)
  FROM public.settlements WHERE game_id IN (SELECT test.g(n) FROM generate_series(1, 9) n) $$;

:member
SELECT test.closed(1, '2026-12-24', 1, 2); SELECT test.closed(2, '2026-12-24', 2, 3);
SELECT test.closed(3, '2026-12-23', 4, 5);          -- another evening
SELECT test.closed(4, '2026-12-24', 6, 7, 'USD');   -- another currency
SELECT test.ok('each game starts with its own', test.owed() = '1:1>2=100 2:2>3=100 3:4>5=100 4:6>7=100');
SELECT test.ok('a missing game is refused', test.settle(ARRAY[1], 1, 3, 100)->>'error' = 'evening_changed');
SELECT test.ok('a game of another day is refused', test.settle(ARRAY[1,2,3], 1, 3, 100)->>'error' = 'evening_changed');
SELECT test.ok('wrong sums are refused', test.settle(ARRAY[1,2], 1, 3, 90)->>'error' = 'settlements_mismatch');
SELECT test.ok('wrong people are refused', test.settle(ARRAY[1,2], 2, 3, 100)->>'error' = 'settlements_mismatch');
SELECT test.ok('garbage is refused', public.settle_evening(test.g(1), ARRAY[test.g(1),test.g(2)], '[{"from_player_id":"x","to_player_id":"y","amount":1}]')->>'error' = 'invalid_settlements');
SELECT test.ok('a refusal changes nothing', test.owed() = '1:1>2=100 2:2>3=100 3:4>5=100 4:6>7=100');
SELECT test.ok('one list for the evening', test.settle(ARRAY[1,2], 1, 3, 100)->>'success' = 'true');
SELECT test.ok('on the last game, others untouched', test.owed() = '2:1>3=100 3:4>5=100 4:6>7=100');
SELECT test.ok('saving again changes nothing', test.settle(ARRAY[2,1], 1, 3, 100)->>'success' = 'true' AND test.owed() = '2:1>3=100 3:4>5=100 4:6>7=100');
:stranger
SELECT test.ok('strangers are refused', test.settle(ARRAY[1,2], 1, 3, 100)->>'error' = 'not_group_member');
:member
SELECT public.reopen_game_atomic(test.g(2));
SELECT test.ok('reopening the last game: the first gets its own back', test.settle(ARRAY[1], 1, 2, 100)->>'success' = 'true' AND test.owed() = '1:1>2=100 3:4>5=100 4:6>7=100');
RESET ROLE; SET ROLE anon; SET request.jwt.claim.sub = '';
DO $$ BEGIN PERFORM public.settle_evening(test.g(1), ARRAY[test.g(1)], '[]'); RAISE EXCEPTION 'FAILED: open to all'; EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
RESET ROLE;

-- ===== prizes by the number of players =====
:host
CREATE FUNCTION pg_temp.prizes(n INT, buy INT) RETURNS TEXT LANGUAGE plpgsql AS $$ DECLARE g UUID; r TEXT; BEGIN
  g := (public.create_tournament('00000000-0000-0000-0000-0000000000a1', gen_random_uuid(), test.settings() || jsonb_build_object('buy_in', buy), ARRAY(SELECT test.p(i) FROM generate_series(1, n) i))->>'game_id')::uuid;
  r := public.tournament_clock(g, gen_random_uuid(), 1, 'start')->>'prizes';
  DELETE FROM public.games WHERE id = g; RETURN r; END $$;
SELECT test.ok('up to four: winner takes all', pg_temp.prizes(4, 50) = '[200]');
SELECT test.ok('five and six: two places', pg_temp.prizes(5, 50) = '[163, 87]' AND pg_temp.prizes(6, 100) = '[390, 210]');
SELECT test.ok('seven and up: three places, remainder first', pg_temp.prizes(7, 33) = '[116, 69, 46]' AND pg_temp.prizes(9, 100) = '[450, 270, 180]');
RESET ROLE;
\o
\echo 'evening database tests passed'
