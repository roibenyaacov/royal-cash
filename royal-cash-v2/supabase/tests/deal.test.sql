-- Ending with a split (migration 044). Runs after tournaments.test.sql.
\o /dev/null
RESET ROLE;
CREATE FUNCTION test.deal(ns INT[], amounts INT[], winner INT DEFAULT NULL) RETURNS JSONB LANGUAGE sql AS $$
  SELECT public.finish_tournament_deal(test.v('g'), gen_random_uuid(),
    (SELECT jsonb_agg(jsonb_build_object('player_id', test.p(n), 'amount', a)) FROM unnest(ns, amounts) u(n, a)),
    CASE WHEN winner IS NOT NULL THEN test.p(winner) END) $$;
-- What closing should be given: a deal's amounts for those in it, prizes for the rest.
CREATE FUNCTION test.deal_rows() RETURNS JSONB LANGUAGE sql AS $$
  SELECT jsonb_agg(jsonb_build_object('player_id', id, 'total_buy_in', paid, 'cash_out', pr, 'game_net', pr - paid,
    'expense_credit', 0, 'expense_debt', 0, 'final_balance', pr - paid))
  FROM (SELECT x->'player_id' id, (x->>'entries')::int * 100 paid, COALESCE(
      (SELECT (d->>'amount')::int FROM jsonb_array_elements(test.st()->'deal'->'prizes') d WHERE d->'player_id' = x->'player_id'),
      (test.st()->'prizes'->>((x->>'place')::int - 1))::int, 0) pr
    FROM jsonb_array_elements(test.st()->'players') x) s $$;

:host
UPDATE test.vars SET v = public.create_tournament('00000000-0000-0000-0000-0000000000a1', gen_random_uuid(), test.settings(),
  ARRAY(SELECT test.p(i) FROM generate_series(1, 7) i))->>'game_id' WHERE k = 'g';
SELECT test.ok('not before it starts', test.deal(ARRAY[1,2,3,4,5,6,7], ARRAY[700,0,0,0,0,0,0])->>'error' = 'not_started');
SELECT test.clock('start');
SELECT test.bust(7, 6, 5, 4, 3);
SELECT test.ok('prizes', test.st()->>'prizes' = '[350, 210, 140]');
:member
SELECT test.ok('third keeps the third prize', test.deal(ARRAY[1,2], ARRAY[350,350])->>'error' = 'deal_mismatch');
SELECT test.ok('someone already out', test.deal(ARRAY[1,3], ARRAY[280,280])->>'error' = 'deal_changed');
SELECT test.ok('someone missing', test.deal(ARRAY[1], ARRAY[560])->>'error' = 'deal_changed');
SELECT test.ok('the same one twice', test.deal(ARRAY[1,1], ARRAY[280,280])->>'error' = 'deal_changed');
SELECT test.ok('less than nothing', test.deal(ARRAY[1,2], ARRAY[600,-40])->>'error' = 'deal_mismatch');
SELECT test.ok('a winner from outside', test.deal(ARRAY[1,2], ARRAY[280,280], 3)->>'error' = 'invalid_deal');
SELECT test.ok('garbage', public.finish_tournament_deal(test.v('g'), gen_random_uuid(), '[{"player_id":"x","amount":1},{"player_id":"y","amount":"z"}]')->>'error' = 'invalid_deal');
SELECT test.ok('a refusal changes nothing', test.st()->>'state' = 'running' AND test.st()->'deal' = 'null');
:stranger
SELECT test.ok('strangers are refused', test.deal(ARRAY[1,2], ARRAY[280,280])->>'error' = 'not_group_member');
:member
SELECT test.ok('a deal with a winner', test.deal(ARRAY[1,2], ARRAY[300,260], 1)->>'state' = 'finished');
SELECT test.ok('it is remembered', test.st()->'deal'->>'winner_id' = test.p(1)::text);
SELECT test.ok('undone with the end', test.undo('finish')->>'state' = 'paused' AND test.st()->'deal' = 'null');
SELECT test.ok('and again without one', test.deal(ARRAY[2,1], ARRAY[260,300])->>'state' = 'finished' AND test.st()->'deal'->'winner_id' = 'null');
SELECT test.ok('places of the others stay', (test.pl(3)->>'place')::int = 3 AND test.pl(1)->'place' = 'null');
DO $$ BEGIN PERFORM public.close_game_atomic(test.v('g'), '[]', jsonb_set(test.deal_rows(), '{0,cash_out}', '350'), '[]'); RAISE EXCEPTION 'FAILED: other amounts accepted'; EXCEPTION WHEN check_violation THEN NULL; END $$;
SELECT test.ok('close', public.close_game_atomic(test.v('g'), '[]', test.deal_rows(), '[]')->>'success' = 'true');
RESET ROLE; SET ROLE anon; SET request.jwt.claim.sub = '';
DO $$ BEGIN PERFORM public.finish_tournament_deal(test.v('g'), gen_random_uuid(), '[]'); RAISE EXCEPTION 'FAILED: open to all'; EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
RESET ROLE;
\o
\echo 'deal database tests passed'
