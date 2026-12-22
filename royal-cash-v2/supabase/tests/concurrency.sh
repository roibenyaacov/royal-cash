#!/usr/bin/env bash
# Phones acting at the same moment. Called by run.sh with the server's folder.
set -euo pipefail
export PGOPTIONS="-c client_min_messages=warning -c request.jwt.claim.sub=00000000-0000-0000-0000-000000000002 -c role=authenticated"
q() { psql -h "$1" -U postgres -d postgres -v ON_ERROR_STOP=1 -qAt -c "$2"; }
D=$1; OUT=$(mktemp -d); trap 'rm -rf "$OUT"' EXIT
G=$(q "$D" "SELECT public.create_tournament('00000000-0000-0000-0000-0000000000a1', gen_random_uuid(), test.settings(), ARRAY(SELECT test.p(n) FROM generate_series(1,8) n))->>'game_id'")
q "$D" "SELECT public.tournament_clock('$G', gen_random_uuid(), 1, 'start')" >/dev/null
fail() { echo "FAILED: $1"; cat "$OUT"/*; exit 1; }

# 12 phones tap "next level" on the same version: exactly one moves it.
for i in $(seq 12); do q "$D" "SELECT COALESCE(public.tournament_clock('$G', gen_random_uuid(), 2, 'next')->>'error', 'moved')" >"$OUT/n$i" 2>&1 & done; wait
[ "$(cat "$OUT"/n* | grep -c '^moved$')" = 1 ] && [ "$(cat "$OUT"/n* | grep -c '^version_conflict$')" = 11 ] || fail "next level"
rm "$OUT"/*

# One tap sent 12 times on bad reception: one entry.
C=$(q "$D" "SELECT gen_random_uuid()")
for i in $(seq 12); do q "$D" "SELECT public.add_tournament_entry('$G', '$C', test.p(1))->>'error'" >"$OUT/r$i" 2>&1 & done; wait
[ "$(q "$D" "SELECT count(*) FROM public.buy_ins WHERE game_id = '$G'")" = 9 ] || fail "repeated tap"
rm "$OUT"/*

# Re-entries, busts and TV reads all at once: no deadlock, nobody lost.
for n in 1 2 3 4 5 6; do
  q "$D" "SELECT public.add_tournament_entry('$G', gen_random_uuid(), test.p($n))->>'error'" >"$OUT/a$n" 2>&1 &
  q "$D" "SELECT public.bust_players('$G', gen_random_uuid(), jsonb_build_array(jsonb_build_object('player_id', test.p($n), 'rebuy', true)))->>'error'" >"$OUT/b$n" 2>&1 &
  q "$D" "SELECT public.get_tournament_state('$G')->>'error'" >"$OUT/s$n" 2>&1 &
done; wait
[ -z "$(cat "$OUT"/* | tr -d '\n')" ] || fail "mixed load"
[ "$(q "$D" "SELECT public.get_tournament_state('$G')->>'pot'")" = 2100 ] || fail "pot after mixed load"
echo "concurrency tests passed"
