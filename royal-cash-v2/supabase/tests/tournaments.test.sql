-- Behaviour of migrations 039 + 041. Run with supabase/tests/run.sh.
-- Every step is its own transaction, as each call from the app is.
\set QUIET on
CREATE SCHEMA test;
CREATE TABLE test.vars (k TEXT PRIMARY KEY, v TEXT);
CREATE FUNCTION test.v(p TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$ SELECT v::uuid FROM test.vars WHERE k = p $$;
CREATE FUNCTION test.p(n INT) RETURNS UUID LANGUAGE sql IMMUTABLE AS $$ SELECT ('00000000-0000-0000-0000-0000000001' || lpad(n::text, 2, '0'))::uuid $$;
CREATE FUNCTION test.ok(label TEXT, cond BOOLEAN) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', label; END IF; END $$;
-- plpgsql, not sql: an inlined function would read the state from before the
-- other calls in the same statement.
CREATE FUNCTION test.st() RETURNS JSONB LANGUAGE plpgsql AS $$ BEGIN RETURN public.get_tournament_state(test.v('g')); END $$;
CREATE FUNCTION test.ver() RETURNS INT LANGUAGE sql AS $$ SELECT (test.st()->>'version')::int $$;
CREATE FUNCTION test.pl(n INT) RETURNS JSONB LANGUAGE sql AS $$
  SELECT x FROM jsonb_array_elements(test.st()->'players') x WHERE x->>'player_id' = test.p(n)::text $$;
CREATE FUNCTION test.ev(p_type TEXT) RETURNS BIGINT LANGUAGE plpgsql AS $$ BEGIN
  RETURN (SELECT max(id) FROM public.tournament_events WHERE game_id = test.v('g') AND type = p_type AND undone_at IS NULL); END $$;
CREATE FUNCTION test.clock(a TEXT, d INT DEFAULT 0) RETURNS JSONB LANGUAGE sql AS $$
  SELECT public.tournament_clock(test.v('g'), gen_random_uuid(), test.ver(), a, d) $$;
CREATE FUNCTION test.undo(t TEXT) RETURNS JSONB LANGUAGE sql AS $$
  SELECT public.undo_tournament_event(test.v('g'), gen_random_uuid(), test.ev(t)) $$;
CREATE FUNCTION test.bust(VARIADIC ns INT[]) RETURNS JSONB LANGUAGE sql AS $$
  SELECT public.bust_players(test.v('g'), gen_random_uuid(),
    (SELECT jsonb_agg(jsonb_build_object('player_id', test.p(abs(n)), 'rebuy', n < 0) ORDER BY o)
     FROM unnest(ns) WITH ORDINALITY u(n, o))) $$;                -- negative = re-enters
CREATE FUNCTION test.add(n INT) RETURNS JSONB LANGUAGE sql AS $$ SELECT public.add_tournament_entry(test.v('g'), gen_random_uuid(), test.p(n)) $$;
CREATE FUNCTION test.minus(n INT) RETURNS JSONB LANGUAGE sql AS $$ SELECT public.remove_tournament_entry(test.v('g'), gen_random_uuid(), test.p(n)) $$;
CREATE FUNCTION test.edit(p JSONB) RETURNS JSONB LANGUAGE sql AS $$ SELECT public.update_tournament_settings(test.v('g'), gen_random_uuid(), test.ver(), p) $$;
CREATE FUNCTION test.settings() RETURNS JSONB LANGUAGE sql AS $$ SELECT '{"name":"Test","buy_in":100,"starting_stack":10000,"rebuy_until_level":2,
  "levels":[{"kind":"level","duration_sec":600,"small_blind":50,"big_blind":100},{"kind":"level","duration_sec":600,"small_blind":75,"big_blind":150},
  {"kind":"break","duration_sec":300},{"kind":"level","duration_sec":600,"small_blind":100,"big_blind":200}]}'::jsonb $$;
-- Takes its argument once (BETWEEN would run the action twice).
CREATE FUNCTION test.at(s JSONB, ms INT) RETURNS BOOLEAN LANGUAGE plpgsql AS $$
BEGIN RETURN (s->>'elapsed_ms')::int - ms BETWEEN 0 AND 1000; END $$;
-- Moves time on by making the clock look like it was started earlier.
CREATE FUNCTION test.pass(sec INT) RETURNS VOID LANGUAGE sql SECURITY DEFINER AS $$
  UPDATE public.tournaments SET running_since = running_since - make_interval(secs => sec) WHERE game_id = test.v('g') $$;
CREATE FUNCTION test.result_rows() RETURNS JSONB LANGUAGE sql AS $$
  SELECT jsonb_agg(jsonb_build_object('player_id', x->'player_id', 'total_buy_in', (x->>'entries')::int * 100,
    'cash_out', pr, 'game_net', pr - (x->>'entries')::int * 100, 'expense_credit', 0, 'expense_debt', 0,
    'final_balance', pr - (x->>'entries')::int * 100))
  FROM (SELECT x, COALESCE((test.st()->'prizes'->>((x->>'place')::int - 1))::int, 0) pr
        FROM jsonb_array_elements(test.st()->'players') x) s $$;
GRANT USAGE ON SCHEMA test TO authenticated, anon;
GRANT ALL ON test.vars TO authenticated, anon;

INSERT INTO auth.users(id, email) VALUES
 ('00000000-0000-0000-0000-000000000001','host@x'),('00000000-0000-0000-0000-000000000002','member@x'),('00000000-0000-0000-0000-000000000003','stranger@x');
INSERT INTO public.profiles(id, full_name) SELECT id, email FROM auth.users ON CONFLICT DO NOTHING;
INSERT INTO public.groups(id, name, owner_id) VALUES ('00000000-0000-0000-0000-0000000000a1','G','00000000-0000-0000-0000-000000000001');
INSERT INTO public.group_members(group_id, user_id, role) VALUES
 ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-000000000001','owner'),
 ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-000000000002','member') ON CONFLICT DO NOTHING;
INSERT INTO public.players(id, group_id, display_name) SELECT test.p(n), '00000000-0000-0000-0000-0000000000a1', 'P'||n FROM generate_series(1,9) n;
\set host 'SET ROLE authenticated; SET request.jwt.claim.sub = \'00000000-0000-0000-0000-000000000001\';'
\set member 'SET ROLE authenticated; SET request.jwt.claim.sub = \'00000000-0000-0000-0000-000000000002\';'
\set stranger 'SET ROLE authenticated; SET request.jwt.claim.sub = \'00000000-0000-0000-0000-000000000003\';'
\o /dev/null

-- ===== create, schedule, edit =====
:host
INSERT INTO test.vars VALUES ('c1', gen_random_uuid());
INSERT INTO test.vars SELECT 'g', public.create_tournament('00000000-0000-0000-0000-0000000000a1', test.v('c1'),
  test.settings() || '{"scheduled_at":"2030-01-05T19:00:00Z"}', ARRAY[test.p(1),test.p(2),test.p(3),test.p(4),test.p(5),test.p(6),test.p(7)])->>'game_id';
SELECT test.ok('create twice makes one', public.create_tournament('00000000-0000-0000-0000-0000000000a1', test.v('c1'), test.settings(), '{}')->>'game_id' = test.v('g')::text);
SELECT test.ok('date follows the schedule', test.st()->>'date' = '2030-01-05' AND test.st()->>'state' = 'lobby');
SELECT test.ok('bad settings leave nothing behind', public.create_tournament('00000000-0000-0000-0000-0000000000a1', gen_random_uuid(), test.settings() || '{"payout_percents":[50,40]}', '{}')->>'error' = 'invalid_payouts'
  AND public.create_tournament('00000000-0000-0000-0000-0000000000a1', gen_random_uuid(), test.settings() || '{"buy_in":"x"}', '{}')->>'error' = 'invalid_settings');
SELECT test.ok('one game exists', (SELECT count(*) FROM public.games) = 1);
SELECT test.ok('reschedule', test.edit('{"scheduled_at":"2030-01-06T19:00:00Z"}')->>'date' = '2030-01-06');
SELECT test.ok('undo reschedule', test.undo('settings')->>'date' = '2030-01-05');
SELECT test.ok('stale version refused', public.update_tournament_settings(test.v('g'), gen_random_uuid(), 0, '{"name":"x"}')->>'error' = 'version_conflict');
:member
SELECT test.ok('only the host edits', test.edit('{"name":"x"}')->>'error' = 'host_only' AND test.st()->>'can_edit' = 'false');
:stranger
SELECT test.ok('stranger sees nothing', test.st()->>'error' = 'not_group_member' AND (SELECT count(*) FROM public.tournament_events) = 0);
SELECT test.ok('stranger does nothing', public.bust_players(test.v('g'), gen_random_uuid(), '[]')->>'error' = 'not_group_member'
  AND public.create_tournament('00000000-0000-0000-0000-0000000000a1', gen_random_uuid(), test.settings(), '{}')->>'error' = 'not_group_member');

-- ===== start and clock =====
:member
SELECT test.ok('no bust before start', test.bust(1)->>'error' = 'not_started');
SELECT test.ok('start', test.clock('start')->>'state' = 'running');
SELECT test.ok('one entry each, today', test.st()->>'pot' = '700' AND test.st()->>'date' = (now() at time zone 'utc')::date::text);
SELECT test.ok('undo start', test.undo('start')->>'state' = 'lobby' AND test.st()->>'pot' = '0' AND test.st()->>'date' = '2030-01-05');
SELECT test.clock('start');
SELECT test.pass(30);
SELECT test.ok('adding a minute stays in the level', (test.clock('adjust', 60)->>'elapsed_ms')::int < 1000);
SELECT test.ok('undo adjust', test.at(test.undo('adjust'), 30000));
SELECT test.ok('next', test.at(test.clock('next'), 600000));
SELECT test.ok('prev', (test.clock('prev')->>'elapsed_ms')::int < 1000);
SELECT test.ok('double tap on next moves once', (SELECT public.tournament_clock(test.v('g'), c, v, 'next')->>'version' = public.tournament_clock(test.v('g'), c, v, 'next')->>'version'
  AND public.tournament_clock(test.v('g'), gen_random_uuid(), v, 'next')->>'error' = 'version_conflict' FROM (SELECT gen_random_uuid() c, test.ver() v) s));
SELECT test.ok('in level 2', test.at(test.st(), 600000));
SELECT test.ok('pause stops', test.clock('pause')->>'running' = 'false' AND test.st()->>'paused_at' IS NOT NULL);
SELECT test.ok('pause has no undo', test.undo('pause')->>'error' = 'not_undoable');
SELECT test.clock('resume');
:host
SELECT test.ok('a level that began is locked', test.edit(jsonb_build_object('levels', jsonb_set(test.st()->'levels', '{1,duration_sec}', '900')))->>'error' = 'level_already_started');
SELECT test.ok('a later level is not', test.edit(jsonb_build_object('levels', jsonb_set(test.st()->'levels', '{3,duration_sec}', '900')))->'levels'->3->>'duration_sec' = '900');
SELECT test.ok('buy-in is locked', test.edit('{"buy_in":50}')->>'error' = 'already_started');

-- ===== players and money =====
:member
SELECT test.ok('auto prizes for 7', test.st()->'prizes' = '[350,210,140]');
INSERT INTO test.vars VALUES ('c2', gen_random_uuid());
SELECT public.add_tournament_entry(test.v('g'), test.v('c2'), test.p(1));
SELECT public.add_tournament_entry(test.v('g'), test.v('c2'), test.p(1));
SELECT test.ok('double tap on plus is one entry', test.st()->>'pot' = '800');
SELECT test.ok('minus: still in', test.minus(1)->>'pot' = '700' AND test.pl(1)->>'out' = 'false');
SELECT test.ok('minus stops at one entry', test.minus(1)->>'error' = 'only_entry');
-- 7 and 6 leave on one hand, 5 re-enters: 6 had more chips, so 6 is above 7.
SELECT test.ok('several at once', test.bust(7, 6, -5)->>'players_left' = '5');
SELECT test.ok('order within a hand', test.pl(7)->>'place' = '7' AND test.pl(6)->>'place' = '6' AND test.pl(5)->>'entries' = '2');
SELECT test.ok('undo takes the whole group back', test.undo('bust')->>'players_left' = '7' AND test.st()->>'pot' = '700');
SELECT test.bust(7, 6, -5);
SELECT test.ok('all or nothing', test.bust(4, 7)->>'error' = 'player_already_out' AND test.pl(4)->>'out' = 'false');
SELECT test.ok('same player twice', test.bust(4, 4)->>'error' = 'player_already_out');
SELECT test.ok('someone stays', test.bust(1,2,3,4,5)->>'error' = 'last_player');
SELECT test.ok('minus on a bust re-entry puts them out, in their place', test.minus(5)->>'pot' = '700' AND test.pl(5)->>'place' = '5' AND test.pl(6)->>'place' = '6');
SELECT test.ok('undo minus', test.undo('entry_removed')->>'pot' = '800' AND test.pl(5)->>'out' = 'false');
SELECT test.ok('plus brings back', test.add(7)->>'players_left' = '6');
SELECT test.ok('bust undo waits for the later action', test.undo('bust')->>'error' = 'has_later_action');
SELECT test.ok('minus sends back out', test.minus(7)->>'players_left' = '5' AND test.pl(7)->>'place' = '7');
SELECT test.ok('late entry', test.add(8)->>'players_left' = '6');
SELECT test.ok('undo late entry', test.undo('late_entry')->>'players_left' = '5' AND test.pl(8) IS NULL);
SELECT test.add(8);

-- ===== the window closes as the break starts =====
SELECT test.pass(600);
SELECT test.ok('closed', test.st()->>'rebuy_open' = 'false' AND test.add(7)->>'error' = 'rebuy_closed' AND test.bust(-1)->>'error' = 'rebuy_closed' AND test.minus(5)->>'error' = 'rebuy_closed');
SELECT test.ok('a refused re-entry changes nothing', test.pl(1)->>'out' = 'false' AND test.st()->>'pot' = '900');

-- ===== going around the functions =====
DO $$ BEGIN INSERT INTO public.buy_ins(game_id, player_id, amount) VALUES (test.v('g'), test.p(1), 100); RAISE EXCEPTION 'FAILED: direct buy-in'; EXCEPTION WHEN check_violation THEN NULL; END $$;
DO $$ BEGIN DELETE FROM public.buy_ins WHERE game_id = test.v('g'); RAISE EXCEPTION 'FAILED: direct delete'; EXCEPTION WHEN check_violation THEN NULL; END $$;
DO $$ BEGIN DELETE FROM public.game_players WHERE game_id = test.v('g'); RAISE EXCEPTION 'FAILED: direct unseat'; EXCEPTION WHEN check_violation THEN NULL; END $$;
DO $$ BEGIN UPDATE public.games SET default_buy_in = 1 WHERE id = test.v('g'); RAISE EXCEPTION 'FAILED: direct buy-in change'; EXCEPTION WHEN check_violation THEN NULL; END $$;
DO $$ BEGIN DELETE FROM public.tournament_busts; RAISE EXCEPTION 'FAILED: direct un-bust'; EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
DO $$ BEGIN PERFORM * FROM public.tv_displays; RAISE EXCEPTION 'FAILED: tv table readable'; EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
DO $$ BEGIN PERFORM public.tournament_log(test.v('g'), NULL, 'finish'); RAISE EXCEPTION 'FAILED: helper callable'; EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
UPDATE public.game_players SET seat_order = 1 WHERE game_id = test.v('g') AND player_id = test.p(1);

-- ===== televisions =====
SET ROLE anon; SET request.jwt.claim.sub = '';
CREATE TEMP TABLE tv AS SELECT public.create_tv_pairing() j;
GRANT SELECT ON tv TO authenticated;
SELECT test.ok('tv waits for pairing', (SELECT public.get_tournament_display(j->>'device_token')->>'status' FROM tv) = 'unpaired');
SELECT test.ok('anon reaches nothing else', NOT has_function_privilege('anon', 'public.get_tournament_state(uuid)', 'execute') AND NOT has_function_privilege('anon', 'public.claim_tv(text,uuid,text)', 'execute'));
:stranger
SELECT test.ok('stranger cannot claim', (SELECT public.claim_tv(j->>'code', test.v('g'))->>'error' FROM tv) = 'not_group_member');
:member
SELECT test.ok('claim by code', (SELECT public.claim_tv(j->>'code', test.v('g'), 'Salon')->>'success' FROM tv) = 'true');
SELECT test.ok('a code works once', (SELECT public.claim_tv(j->>'code', test.v('g'))->>'error' FROM tv) = 'invalid_code');
INSERT INTO test.vars SELECT 'tv', public.list_group_tvs('00000000-0000-0000-0000-0000000000a1')->0->>'id';
SET ROLE anon; SET request.jwt.claim.sub = '';
SELECT test.ok('tv shows, without names or money', (SELECT d->>'status' = 'show' AND d->>'players_left' = '6' AND d->'pot' = 'null' AND d::text NOT LIKE '%player_id%' FROM (SELECT public.get_tournament_display(j->>'device_token') d FROM tv) x));
SELECT test.ok('a paired tv gets no new code', (SELECT public.create_tv_pairing(j->>'device_token')->>'status' FROM tv) = 'paired');
CREATE TEMP TABLE tv2 AS SELECT public.create_tv_pairing() j; GRANT SELECT ON tv2 TO authenticated;
:member
SELECT test.ok('claim by qr', (SELECT public.claim_tv(j->>'secret', test.v('g'))->>'success' FROM tv2) = 'true');
:stranger
SELECT test.ok('stranger cannot steer a tv', public.show_on_tv(test.v('tv'), NULL)->>'error' = 'not_found' AND public.revoke_tv(test.v('tv'))->>'error' = 'not_found' AND public.rename_tv(test.v('tv'), 'x')->>'error' = 'not_found' AND public.list_group_tvs('00000000-0000-0000-0000-0000000000a1') = '[]');
:host
DO $$ BEGIN FOR i IN 1..10 LOOP PERFORM public.claim_tv('nope', test.v('g')); END LOOP; END $$;
SELECT test.ok('guessing is limited', public.claim_tv('nope', test.v('g'))->>'error' = 'too_many_attempts');

-- ===== to the end =====
:member
SELECT test.bust(8); SELECT test.bust(5); SELECT test.bust(4, 3);
SELECT test.ok('not finished with two', public.finish_tournament(test.v('g'), gen_random_uuid())->>'error' = 'players_left');
SELECT test.ok('last bust stops the clock', test.bust(2)->>'state' = 'paused' AND test.pl(1)->>'place' = '1');
SELECT test.ok('undoing it starts the clock again', test.undo('bust')->>'state' = 'running');
SELECT test.bust(2);
SELECT test.ok('close needs a confirmed winner', (SELECT count(*) FROM public.game_results) = 0);
DO $$ BEGIN PERFORM public.close_game_atomic(test.v('g'), '[]', test.result_rows(), '[]'); RAISE EXCEPTION 'FAILED: closed early'; EXCEPTION WHEN check_violation THEN NULL; END $$;
SELECT test.ok('finish', public.finish_tournament(test.v('g'), gen_random_uuid())->>'state' = 'finished');
SELECT test.ok('undo finish', test.undo('finish')->>'state' = 'paused');
SELECT public.finish_tournament(test.v('g'), gen_random_uuid());
SELECT test.ok('prizes add up', test.st()->'prizes' = '[450,270,180]' AND test.st()->>'pot' = '900');
SELECT test.ok('every place once', (SELECT count(DISTINCT x->>'place') = 8 AND max((x->>'place')::int) = 8 FROM jsonb_array_elements(test.st()->'players') x));
SELECT test.ok('nets add to zero', (SELECT sum((r->>'game_net')::int) = 0 FROM jsonb_array_elements(test.result_rows()) r));
DO $$ BEGIN PERFORM public.close_game_atomic(test.v('g'), '[]', jsonb_set(test.result_rows(), '{0,cash_out}', '1'), '[]'); RAISE EXCEPTION 'FAILED: wrong prize accepted'; EXCEPTION WHEN check_violation THEN NULL; END $$;
SELECT test.ok('close', public.close_game_atomic(test.v('g'), '[]', test.result_rows(), '[]')->>'success' = 'true');
SELECT test.ok('finalize', public.finalize_game_with_stats(test.v('g'), '00000000-0000-0000-0000-0000000000a1')->>'success' = 'true');
SELECT test.ok('nothing after close', test.undo('finish')->>'error' = 'not_active');
SELECT test.ok('reopen, then correct', public.reopen_game_atomic(test.v('g'))->>'success' = 'true' AND test.undo('finish')->>'state' = 'paused');
SELECT test.ok('undo chain: busts in reverse', test.undo('bust')->>'players_left' = '2' AND test.undo('bust')->>'players_left' = '4');
SET ROLE anon; SET request.jwt.claim.sub = '';
SELECT test.ok('log is private', (SELECT count(*) FROM public.tournament_events) = 0);
:member
SELECT test.ok('revoke tv', public.revoke_tv(test.v('tv'))->>'success' = 'true');
SELECT test.ok('revoked key is dead', (SELECT public.get_tournament_display(j->>'device_token')->>'error' FROM tv) = 'unknown_device');
DELETE FROM public.games WHERE id = test.v('g');
SELECT test.ok('cancelling removes it all', (SELECT count(*) FROM public.games) = 0);
RESET ROLE;
SELECT test.ok('nothing left', (SELECT count(*) FROM public.buy_ins) + (SELECT count(*) FROM public.tournaments) + (SELECT count(*) FROM public.tournament_events) = 0);
SELECT test.ok('the tv waits', (SELECT public.get_tournament_display(j->>'device_token')->>'status' FROM tv2) = 'waiting');

-- ===== rounding and small fields =====
:host
INSERT INTO test.vars SELECT 'g3', public.create_tournament('00000000-0000-0000-0000-0000000000a1', gen_random_uuid(), test.settings() || '{"buy_in":33,"payout_percents":[50,30,20]}', ARRAY[test.p(1),test.p(2)])->>'game_id';
SELECT test.ok('two players, three prizes', public.tournament_clock(test.v('g3'), gen_random_uuid(), 1, 'start')->'prizes' = '[47,19]');
DELETE FROM public.games WHERE id = test.v('g3');

-- ===== cash is untouched =====
:member
INSERT INTO public.games(id, group_id, name, default_buy_in, created_by) VALUES ('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000a1','cash',50,'00000000-0000-0000-0000-000000000002');
INSERT INTO public.game_players(game_id, player_id) VALUES ('00000000-0000-0000-0000-0000000000c1', test.p(1));
INSERT INTO public.buy_ins(game_id, player_id, amount) VALUES ('00000000-0000-0000-0000-0000000000c1', test.p(1), 70);
UPDATE public.games SET default_buy_in = 60 WHERE id = '00000000-0000-0000-0000-0000000000c1';
DELETE FROM public.buy_ins WHERE game_id = '00000000-0000-0000-0000-0000000000c1';
DELETE FROM public.game_players WHERE game_id = '00000000-0000-0000-0000-0000000000c1';
SELECT test.ok('close cash', public.close_game_atomic('00000000-0000-0000-0000-0000000000c1', '[]', '[]', '[]')->>'success' = 'true');
RESET ROLE;
\o
\echo 'tournament database tests passed'
