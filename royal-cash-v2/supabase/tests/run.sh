#!/usr/bin/env bash
# Runs every migration and then the database tests on a throwaway local
# Postgres 16. Never touches a real project.
#   supabase/tests/run.sh        (as root it runs the server as "postgres")
set -euo pipefail
cd "$(dirname "$0")"
BIN=${PG_BIN:-/usr/lib/postgresql/16/bin}
DIR=$(mktemp -d /tmp/rc-pgtest.XXXXXX)
as_pg() { if [ "$(id -u)" = 0 ]; then su postgres -c "$1"; else bash -c "$1"; fi; }
if [ "$(id -u)" = 0 ]; then chown postgres "$DIR"; fi
trap 'as_pg "$BIN/pg_ctl -D $DIR/data -m immediate stop" >/dev/null 2>&1 || true; rm -rf "$DIR"' EXIT

as_pg "$BIN/initdb -D $DIR/data -U postgres -A trust -E UTF8" >/dev/null
as_pg "$BIN/pg_ctl -D $DIR/data -o '-k $DIR -c listen_addresses= -c wal_level=logical' -l $DIR/log -w start" >/dev/null
sql() { PGOPTIONS='-c client_min_messages=warning' psql -h "$DIR" -U postgres -d postgres -v ON_ERROR_STOP=1 -qAt "$@"; }

sql -f supabase_shim.sql
for f in ../migrations/0*.sql; do
  # Cash games that exist before 041 must come out of it untouched.
  if [[ $f == *041_* ]]; then sql -f cash_before_041.sql; fi
  # A group from before 043, still with its table off.
  if [[ $f == *043_* ]]; then sql -f cash_after_041.sql -c "INSERT INTO auth.users(id, email) VALUES ('00000000-0000-0000-0000-0000000000e7', 'old@x'); INSERT INTO public.profiles(id, full_name) VALUES ('00000000-0000-0000-0000-0000000000e7', 'old') ON CONFLICT DO NOTHING; INSERT INTO public.groups(id, name, owner_id) VALUES ('00000000-0000-0000-0000-0000000000e8', 'Old', '00000000-0000-0000-0000-0000000000e7')"; fi
  sql -1 -f "$f" >/dev/null || { echo "failed: $f"; exit 1; }
done
sql -1 -f ../migrations/041_tournament_actions.sql   # safe to re-run
sql -1 -f ../migrations/042_evening_settlement.sql
sql -f group_table.test.sql
sql -1 -f ../migrations/044_tournament_deal.sql
sql -f tournaments.test.sql -f evening.test.sql -f deal.test.sql
./concurrency.sh "$DIR"
