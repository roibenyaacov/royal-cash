-- ============================================
-- 041 — Tournaments, second half: scheduling, an action log with undo,
-- several busts in one tap, and televisions that stay paired.
--
-- Builds on 039 and keeps its money model: an entry is a buy_ins row, a
-- player who is out is a tournament_busts row. 039 shipped no screens and its
-- tables are empty, so its functions are replaced here rather than kept
-- beside the new ones. Cash tables are not affected.
--
-- Every change to a running tournament goes through a function below. Each
--   * takes a command_id chosen by the phone, so a double tap or a retry on
--     bad reception is applied once;
--   * locks the tournament row, so two phones never interleave;
--   * writes one tournament_events row, which is what undo works from;
--   * raises tournaments.version, the one thing the other phones listen to;
--   * answers with the full state, or {error: code}.
--
-- Idempotent: safe to re-run.
-- ============================================

-- Triggers below are added to games, buy_ins and game_players. If someone is
-- writing to them right now, give up after five seconds instead of holding up
-- a live table; nothing is applied and it can simply be run again.
SET LOCAL lock_timeout = '5s';

-- Replacing 039 is safe only while no tournament exists.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'tournaments' AND column_name = 'display_token'
  ) AND EXISTS (SELECT 1 FROM public.tournaments) THEN
    RAISE EXCEPTION 'tournaments is not empty: 041 would drop data, stopping';
  END IF;
END $$;

-- --------------------------------------------
-- What 039 had and this replaces
-- --------------------------------------------
DROP FUNCTION IF EXISTS public.create_tournament(UUID, TEXT, INTEGER, INTEGER, INTEGER, INTEGER[], JSONB, UUID[]);
DROP FUNCTION IF EXISTS public.tournament_clock(UUID, TEXT, INTEGER, INTEGER);
DROP FUNCTION IF EXISTS public.update_tournament_settings(UUID, INTEGER, JSONB, INTEGER, INTEGER[], BOOLEAN);
DROP FUNCTION IF EXISTS public.tournament_rebuy(UUID, UUID, UUID);
DROP FUNCTION IF EXISTS public.finish_tournament(UUID);
DROP FUNCTION IF EXISTS public.create_tournament_display_token(UUID);
DROP FUNCTION IF EXISTS public.revoke_tournament_display_token(UUID);
DROP FUNCTION IF EXISTS public.get_tournament_display(TEXT);
ALTER TABLE public.tournaments DROP COLUMN IF EXISTS display_token;

-- --------------------------------------------
-- Tables
-- --------------------------------------------
ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ,  -- NULL = starts when opened
  ADD COLUMN IF NOT EXISTS started_at   TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS finished_at  TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS paused_at    TIMESTAMPTZ;  -- set only while paused

-- Order of going out. Two players can leave on the same hand, so the time
-- alone does not say who placed higher; the larger number lasted longer.
ALTER TABLE public.tournament_busts
  ADD COLUMN IF NOT EXISTS seq INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.tournament_events (
  id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  game_id    UUID NOT NULL REFERENCES public.tournaments(game_id) ON DELETE CASCADE,
  command_id UUID UNIQUE,   -- NULL on rows the server adds by itself
  type       TEXT NOT NULL CHECK (type IN (
               'created', 'start', 'pause', 'resume', 'adjust', 'next', 'prev',
               'settings', 'bust', 'rebuy', 'late_entry', 'entry_removed',
               'finish', 'undo')),
  payload    JSONB NOT NULL DEFAULT '{}'::jsonb,
  actor      UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  undone_at  TIMESTAMPTZ,
  undone_by  UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_tournament_events_game
  ON public.tournament_events(game_id, id);

ALTER TABLE public.tournament_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tournament_events_select ON public.tournament_events;
CREATE POLICY tournament_events_select ON public.tournament_events FOR SELECT
  USING (public.is_group_member(public.game_group_id(game_id)));

-- A bust written straight to the table would be missing from the log.
DROP POLICY IF EXISTS tournament_busts_insert ON public.tournament_busts;
DROP POLICY IF EXISTS tournament_busts_delete ON public.tournament_busts;

-- A television. It has no account: it holds a random key, and only the key's
-- hash is kept here. No policies on purpose: nobody reads this table directly.
CREATE TABLE IF NOT EXISTS public.tv_displays (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_token_hash TEXT NOT NULL UNIQUE,
  group_id          UUID REFERENCES public.groups(id) ON DELETE CASCADE,  -- NULL until paired
  name              TEXT,
  game_id           UUID REFERENCES public.games(id) ON DELETE SET NULL,  -- what it shows now
  pair_code         TEXT UNIQUE,   -- four digits, for typing
  pair_secret       UUID UNIQUE,   -- what the QR code carries
  pair_expires_at   TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tv_displays_group ON public.tv_displays(group_id);
CREATE INDEX IF NOT EXISTS idx_tv_displays_game ON public.tv_displays(game_id);
ALTER TABLE public.tv_displays ENABLE ROW LEVEL SECURITY;

-- Wrong codes per user, to stop someone from typing their way to a stranger's TV.
CREATE TABLE IF NOT EXISTS public.tv_claim_failures (
  user_id    UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_tv_claim_failures_user
  ON public.tv_claim_failures(user_id, created_at);
ALTER TABLE public.tv_claim_failures ENABLE ROW LEVEL SECURITY;

-- --------------------------------------------
-- Guards: direct writes from the app cannot go around the functions.
-- These run as the caller (not SECURITY DEFINER), so current_user tells a
-- direct write from one made inside a function. Deleting a whole game still
-- works: its cascade runs as the table owner.
-- --------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_tournament_rows()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_row   RECORD;
  v_state TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN v_row := OLD; ELSE v_row := NEW; END IF;
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN v_row;
  END IF;
  SELECT state INTO v_state FROM public.tournaments WHERE game_id = v_row.game_id;
  IF NOT FOUND THEN
    RETURN v_row;
  END IF;
  IF TG_TABLE_NAME = 'game_players' THEN
    -- Before the start people come and go freely; seats can always be moved.
    IF v_state = 'lobby' THEN
      RETURN v_row;
    END IF;
    IF TG_OP = 'UPDATE' AND NEW.game_id = OLD.game_id AND NEW.player_id = OLD.player_id THEN
      RETURN v_row;
    END IF;
  END IF;
  RAISE EXCEPTION 'tournament_use_functions' USING ERRCODE = 'check_violation';
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_tournament_buy_ins ON public.buy_ins;
CREATE TRIGGER trg_guard_tournament_buy_ins
  BEFORE INSERT OR UPDATE OR DELETE ON public.buy_ins
  FOR EACH ROW EXECUTE FUNCTION public.guard_tournament_rows();

DROP TRIGGER IF EXISTS trg_guard_tournament_players ON public.game_players;
CREATE TRIGGER trg_guard_tournament_players
  BEFORE INSERT OR UPDATE OR DELETE ON public.game_players
  FOR EACH ROW EXECUTE FUNCTION public.guard_tournament_rows();

CREATE OR REPLACE FUNCTION public.guard_tournament_game()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.kind = 'cash' THEN
      RETURN NEW;
    END IF;
  ELSIF NEW.kind = OLD.kind AND (
    OLD.kind = 'cash'
    OR (NEW.default_buy_in = OLD.default_buy_in AND NEW.status = OLD.status)
  ) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'tournament_use_functions' USING ERRCODE = 'check_violation';
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_tournament_game ON public.games;
CREATE TRIGGER trg_guard_tournament_game
  BEFORE INSERT OR UPDATE ON public.games
  FOR EACH ROW EXECUTE FUNCTION public.guard_tournament_game();

-- As in 039, plus: undoing a removed entry puts the row back even after the
-- re-entry window closed. The setting can only be made inside a function.
CREATE OR REPLACE FUNCTION public.check_tournament_buy_in()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_game RECORD;
BEGIN
  SELECT kind, default_buy_in INTO v_game FROM public.games WHERE id = NEW.game_id;
  IF v_game.kind IS DISTINCT FROM 'tournament' THEN
    RETURN NEW;
  END IF;
  IF NEW.amount <> v_game.default_buy_in THEN
    RAISE EXCEPTION 'tournament_buy_in_amount' USING ERRCODE = 'check_violation';
  END IF;
  IF COALESCE(current_setting('royal.tournament_undo', true), '') <> '1'
     AND NOT public.tournament_rebuy_open(NEW.game_id) THEN
    RAISE EXCEPTION 'rebuy_closed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

-- --------------------------------------------
-- Internal helpers
-- --------------------------------------------

-- As in 039, never negative: a call that waited for the lock can carry a
-- now() slightly older than running_since.
CREATE OR REPLACE FUNCTION public.tournament_elapsed_ms(p_game_id UUID)
RETURNS BIGINT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT t.elapsed_ms
       + CASE WHEN t.running_since IS NULL THEN 0
              ELSE GREATEST(0, (EXTRACT(EPOCH FROM (now() - t.running_since)) * 1000)::BIGINT) END
  FROM public.tournaments t
  WHERE t.game_id = p_game_id;
$$;

-- Prize per place, first place first, in whole currency units. What rounding
-- leaves over goes to first place, so the prizes always add up to the pot.
CREATE OR REPLACE FUNCTION public.tournament_prizes(p_game_id UUID)
RETURNS INTEGER[]
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pot      INTEGER;
  v_players  INTEGER;
  v_percents INTEGER[];
  v_prizes   INTEGER[];
BEGIN
  SELECT COALESCE(SUM(amount), 0) INTO v_pot FROM public.buy_ins WHERE game_id = p_game_id;
  SELECT COUNT(*) INTO v_players FROM public.game_players WHERE game_id = p_game_id;
  SELECT payout_percents INTO v_percents FROM public.tournaments WHERE game_id = p_game_id;
  IF v_players = 0 THEN
    RETURN '{}';
  END IF;
  v_percents := COALESCE(v_percents, CASE
    WHEN v_players <= 4 THEN ARRAY[100]
    WHEN v_players <= 6 THEN ARRAY[65, 35]
    ELSE ARRAY[50, 30, 20]
  END);
  SELECT array_agg((v_pot::BIGINT * p / 100)::INTEGER ORDER BY ord) INTO v_prizes
    FROM unnest(v_percents) WITH ORDINALITY AS u(p, ord)
    WHERE ord <= v_players;
  v_prizes[1] := v_prizes[1] + v_pot - (SELECT SUM(x) FROM unnest(v_prizes) x);
  RETURN v_prizes;
END;
$$;

CREATE OR REPLACE FUNCTION public.tournament_players_left(p_game_id UUID)
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (SELECT COUNT(*) FROM public.game_players WHERE game_id = p_game_id)::INTEGER
       - (SELECT COUNT(*) FROM public.tournament_busts WHERE game_id = p_game_id)::INTEGER;
$$;

-- The checks every command starts with. Locks the tournament until the end of
-- the transaction. NULL = go ahead; 'duplicate' = already applied.
CREATE OR REPLACE FUNCTION public.tournament_begin(p_game_id UUID, p_command_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status TEXT;
BEGIN
  IF auth.uid() IS NULL THEN RETURN 'not_authenticated'; END IF;
  IF p_command_id IS NULL THEN RETURN 'missing_command_id'; END IF;
  IF NOT public.is_group_member(public.game_group_id(p_game_id)) THEN RETURN 'not_group_member'; END IF;
  -- The game first, as close_game_atomic does, so the two can't deadlock.
  SELECT status INTO v_status FROM public.games WHERE id = p_game_id FOR UPDATE;
  PERFORM 1 FROM public.tournaments WHERE game_id = p_game_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.tournament_events
    WHERE command_id = p_command_id AND game_id = p_game_id
  ) THEN
    RETURN 'duplicate';
  END IF;
  IF v_status <> 'active' THEN RETURN 'not_active'; END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.tournament_log(
  p_game_id UUID, p_command_id UUID, p_type TEXT, p_payload JSONB DEFAULT '{}'::jsonb
)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id BIGINT;
BEGIN
  INSERT INTO public.tournament_events (game_id, command_id, type, payload, actor)
    VALUES (p_game_id, p_command_id, p_type, p_payload, auth.uid())
    RETURNING id INTO v_id;
  UPDATE public.tournaments SET version = version + 1, updated_at = now()
    WHERE game_id = p_game_id;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.tournament_is_host(p_game_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.tournaments t
    JOIN public.games g ON g.id = t.game_id
    JOIN public.groups gr ON gr.id = g.group_id
    WHERE t.game_id = p_game_id AND auth.uid() IN (t.created_by, gr.owner_id)
  );
$$;

-- --------------------------------------------
-- State snapshot (members)
-- --------------------------------------------
CREATE OR REPLACE FUNCTION public.get_tournament_state(p_game_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  t      RECORD;
  g      RECORD;
  v_left INTEGER;
BEGIN
  IF NOT public.is_group_member(public.game_group_id(p_game_id)) THEN
    RETURN jsonb_build_object('error', 'not_group_member');
  END IF;
  SELECT * INTO t FROM public.tournaments WHERE game_id = p_game_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;
  SELECT * INTO g FROM public.games WHERE id = p_game_id;
  v_left := public.tournament_players_left(p_game_id);

  RETURN jsonb_build_object(
    -- now(), the same instant elapsed_ms is measured at.
    'server_now_ms', (EXTRACT(EPOCH FROM now()) * 1000)::BIGINT,
    'game_id', p_game_id,
    'group_id', g.group_id,
    'name', g.name,
    'date', g.date,
    'buy_in', g.default_buy_in,
    'currency', g.currency,
    'state', t.state,
    'version', t.version,
    'elapsed_ms', public.tournament_elapsed_ms(p_game_id),
    'running', t.running_since IS NOT NULL,
    'scheduled_at', t.scheduled_at,
    'started_at', t.started_at,
    'paused_at', t.paused_at,
    'finished_at', t.finished_at,
    'starting_stack', t.starting_stack,
    'rebuy_until_level', t.rebuy_until_level,
    'rebuy_close_ms', public.tournament_rebuy_close_ms(p_game_id),
    'rebuy_open', public.tournament_rebuy_open(p_game_id),
    'payout_percents', to_jsonb(t.payout_percents),
    'show_pot_on_display', t.show_pot_on_display,
    'created_by', t.created_by,
    'can_edit', public.tournament_is_host(p_game_id),
    'players_left', v_left,
    'entries', (SELECT COUNT(*) FROM public.buy_ins WHERE game_id = p_game_id),
    'pot', (SELECT COALESCE(SUM(amount), 0) FROM public.buy_ins WHERE game_id = p_game_id),
    'prizes', to_jsonb(public.tournament_prizes(p_game_id)),
    'levels', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'kind', l.kind, 'duration_sec', l.duration_sec,
        'small_blind', l.small_blind, 'big_blind', l.big_blind, 'ante', l.ante
      ) ORDER BY l.position)
      FROM public.tournament_levels l WHERE l.game_id = p_game_id
    ), '[]'::jsonb),
    -- place: NULL while playing; the last one standing is 1.
    'players', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'player_id', gp.player_id,
        'entries', (SELECT COUNT(*) FROM public.buy_ins b
                    WHERE b.game_id = p_game_id AND b.player_id = gp.player_id),
        'out', x.player_id IS NOT NULL,
        'busted_at', x.busted_at,
        'place', CASE
          WHEN x.player_id IS NOT NULL THEN v_left + x.from_top
          WHEN v_left = 1 AND t.state <> 'lobby' THEN 1
        END
      ) ORDER BY gp.seat_order NULLS LAST, gp.joined_at, gp.player_id)
      FROM public.game_players gp
      LEFT JOIN (
        SELECT player_id, busted_at, ROW_NUMBER() OVER (ORDER BY seq DESC) AS from_top
        FROM public.tournament_busts WHERE game_id = p_game_id
      ) x ON x.player_id = gp.player_id
      WHERE gp.game_id = p_game_id
    ), '[]'::jsonb)
  );
END;
$$;

-- --------------------------------------------
-- Settings, shared by create, edit and undo. Applies only the keys present
-- and raises an error code on anything invalid.
-- --------------------------------------------
CREATE OR REPLACE FUNCTION public.tournament_apply_settings(p_game_id UUID, p_patch JSONB)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  t          RECORD;
  v_percents INTEGER[];
  v_started  JSONB;
  v_until    INTEGER;
BEGIN
  SELECT * INTO t FROM public.tournaments WHERE game_id = p_game_id;

  IF t.state <> 'lobby' AND p_patch ?| ARRAY['buy_in', 'starting_stack', 'scheduled_at'] THEN
    RAISE EXCEPTION 'already_started';
  END IF;

  IF p_patch ? 'name' THEN
    IF COALESCE(trim(p_patch->>'name'), '') = '' OR length(p_patch->>'name') > 80 THEN
      RAISE EXCEPTION 'invalid_name';
    END IF;
    UPDATE public.games SET name = trim(p_patch->>'name') WHERE id = p_game_id;
  END IF;

  IF p_patch ? 'buy_in' THEN
    IF COALESCE((p_patch->>'buy_in')::INTEGER, 0) <= 0 THEN
      RAISE EXCEPTION 'invalid_buy_in';
    END IF;
    UPDATE public.games SET default_buy_in = (p_patch->>'buy_in')::INTEGER WHERE id = p_game_id;
  END IF;

  IF p_patch ? 'starting_stack' THEN
    IF COALESCE((p_patch->>'starting_stack')::INTEGER, 0) <= 0 THEN
      RAISE EXCEPTION 'invalid_stack';
    END IF;
    UPDATE public.tournaments SET starting_stack = (p_patch->>'starting_stack')::INTEGER
      WHERE game_id = p_game_id;
  END IF;

  -- games.date is a UTC day, as it is for cash tables, so a table and a
  -- tournament on the same evening always share it.
  IF p_patch ? 'scheduled_at' THEN
    UPDATE public.tournaments SET scheduled_at = (p_patch->>'scheduled_at')::TIMESTAMPTZ
      WHERE game_id = p_game_id;
    UPDATE public.games
      SET date = (COALESCE((p_patch->>'scheduled_at')::TIMESTAMPTZ, now()) AT TIME ZONE 'UTC')::DATE
      WHERE id = p_game_id;
  END IF;

  IF p_patch ? 'payout_percents' THEN
    IF jsonb_typeof(p_patch->'payout_percents') = 'array' THEN
      SELECT array_agg(x::INTEGER ORDER BY ord) INTO v_percents
        FROM jsonb_array_elements_text(p_patch->'payout_percents') WITH ORDINALITY AS u(x, ord);
      IF v_percents IS NULL OR (SELECT SUM(x) FROM unnest(v_percents) x) <> 100
         OR EXISTS (SELECT 1 FROM unnest(v_percents) x WHERE x <= 0) THEN
        RAISE EXCEPTION 'invalid_payouts';
      END IF;
    END IF;
    UPDATE public.tournaments SET payout_percents = v_percents WHERE game_id = p_game_id;
  END IF;

  IF p_patch ? 'show_pot_on_display' THEN
    UPDATE public.tournaments
      SET show_pot_on_display = COALESCE((p_patch->>'show_pot_on_display')::BOOLEAN, false)
      WHERE game_id = p_game_id;
  END IF;

  IF p_patch ? 'levels' THEN
    -- A level that has begun is history: changing it would move the clock.
    IF t.state <> 'lobby' THEN
      SELECT jsonb_agg(to_jsonb(s) - 'start_ms' ORDER BY s.position) INTO v_started FROM (
        SELECT l.position, l.kind, l.duration_sec, l.small_blind, l.big_blind, l.ante,
               (SUM(l.duration_sec) OVER (ORDER BY l.position) - l.duration_sec) * 1000 AS start_ms
        FROM public.tournament_levels l WHERE l.game_id = p_game_id
      ) s WHERE s.start_ms <= public.tournament_elapsed_ms(p_game_id);
    END IF;
    PERFORM public.tournament_replace_levels(p_game_id, p_patch->'levels');
    IF t.state <> 'lobby' AND v_started IS DISTINCT FROM (
      SELECT jsonb_agg(jsonb_build_object(
        'position', l.position, 'kind', l.kind, 'duration_sec', l.duration_sec,
        'small_blind', l.small_blind, 'big_blind', l.big_blind, 'ante', l.ante
      ) ORDER BY l.position)
      FROM public.tournament_levels l
      WHERE l.game_id = p_game_id AND l.position < jsonb_array_length(v_started)
    ) THEN
      RAISE EXCEPTION 'level_already_started';
    END IF;
  END IF;

  IF p_patch ? 'rebuy_until_level' THEN
    v_until := (p_patch->>'rebuy_until_level')::INTEGER;
    UPDATE public.tournaments SET rebuy_until_level = v_until WHERE game_id = p_game_id;
  END IF;
END;
$$;

-- --------------------------------------------
-- Create. p_settings: name, buy_in, starting_stack, levels, and optionally
-- scheduled_at, rebuy_until_level, payout_percents, show_pot_on_display.
-- --------------------------------------------
CREATE OR REPLACE FUNCTION public.create_tournament(
  p_group_id   UUID,
  p_command_id UUID,
  p_settings   JSONB,
  p_player_ids UUID[]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid       UUID := auth.uid();
  v_game_id UUID;
BEGIN
  IF uid IS NULL THEN
    RETURN jsonb_build_object('error', 'not_authenticated');
  END IF;
  IF p_command_id IS NULL THEN
    RETURN jsonb_build_object('error', 'missing_command_id');
  END IF;
  IF NOT public.is_group_member(p_group_id) THEN
    RETURN jsonb_build_object('error', 'not_group_member');
  END IF;
  -- Two taps at once: the second waits here, then finds the first one's row.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_command_id::TEXT, 0));
  SELECT game_id INTO v_game_id FROM public.tournament_events WHERE command_id = p_command_id;
  IF FOUND THEN
    RETURN public.get_tournament_state(v_game_id);
  END IF;
  IF p_settings IS NULL OR NOT (p_settings ?& ARRAY['name', 'buy_in', 'starting_stack', 'levels']) THEN
    RETURN jsonb_build_object('error', 'invalid_settings');
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(COALESCE(p_player_ids, '{}')) pid
    WHERE public.player_group_id(pid) IS DISTINCT FROM p_group_id
  ) THEN
    RETURN jsonb_build_object('error', 'invalid_player');
  END IF;

  -- Placeholders: apply_settings checks and writes the real values.
  INSERT INTO public.games (group_id, name, default_buy_in, currency, status, created_by, kind)
    VALUES (p_group_id, '-', 1, 'ILS', 'active', uid, 'tournament')
    RETURNING id INTO v_game_id;
  INSERT INTO public.tournaments (game_id, starting_stack, created_by)
    VALUES (v_game_id, 1, uid);
  PERFORM public.tournament_apply_settings(v_game_id, p_settings);
  INSERT INTO public.game_players (game_id, player_id)
    SELECT DISTINCT v_game_id, pid FROM unnest(COALESCE(p_player_ids, '{}')) pid;
  PERFORM public.tournament_log(v_game_id, p_command_id, 'created');

  RETURN public.get_tournament_state(v_game_id);
EXCEPTION
  WHEN raise_exception OR check_violation THEN
    RETURN jsonb_build_object('error', SQLERRM);
  WHEN data_exception OR not_null_violation THEN
    RETURN jsonb_build_object('error', 'invalid_settings');
END;
$$;

-- Edit. Whoever opened the tournament, or the group owner.
CREATE OR REPLACE FUNCTION public.update_tournament_settings(
  p_game_id          UUID,
  p_command_id       UUID,
  p_expected_version INTEGER,
  p_patch            JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_error  TEXT;
  v_now    JSONB;
  v_before JSONB;
  t        RECORD;
BEGIN
  v_error := public.tournament_begin(p_game_id, p_command_id);
  IF v_error = 'duplicate' THEN RETURN public.get_tournament_state(p_game_id); END IF;
  IF v_error IS NOT NULL THEN RETURN jsonb_build_object('error', v_error); END IF;
  SELECT * INTO t FROM public.tournaments WHERE game_id = p_game_id;
  IF NOT public.tournament_is_host(p_game_id) THEN
    RETURN jsonb_build_object('error', 'host_only');
  END IF;
  IF t.state = 'finished' THEN
    RETURN jsonb_build_object('error', 'finished');
  END IF;
  IF t.version IS DISTINCT FROM p_expected_version THEN
    RETURN jsonb_build_object('error', 'version_conflict', 'version', t.version);
  END IF;

  -- The old value of every key about to change, for undo.
  v_now := public.get_tournament_state(p_game_id);
  SELECT jsonb_object_agg(k, v_now->k) INTO v_before
    FROM jsonb_object_keys(p_patch) k
    WHERE k IN ('name', 'buy_in', 'starting_stack', 'scheduled_at', 'levels',
                'rebuy_until_level', 'payout_percents', 'show_pot_on_display');
  IF v_before IS NULL THEN
    RETURN jsonb_build_object('error', 'invalid_settings');
  END IF;

  PERFORM public.tournament_apply_settings(p_game_id, p_patch);
  PERFORM public.tournament_log(p_game_id, p_command_id, 'settings',
    jsonb_build_object('before', v_before));
  RETURN public.get_tournament_state(p_game_id);
EXCEPTION
  WHEN raise_exception OR check_violation THEN
    RETURN jsonb_build_object('error', SQLERRM);
  WHEN data_exception OR not_null_violation THEN
    RETURN jsonb_build_object('error', 'invalid_settings');
END;
$$;

-- --------------------------------------------
-- Clock: start | pause | resume | adjust | next | prev
-- The caller states the version it saw; a stale one is refused, so two
-- people tapping "next level" together advance it once.
-- p_delta_sec (adjust only): time added to the current level, or taken off it.
-- --------------------------------------------
CREATE OR REPLACE FUNCTION public.tournament_clock(
  p_game_id          UUID,
  p_command_id       UUID,
  p_expected_version INTEGER,
  p_action           TEXT,
  p_delta_sec        INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_error   TEXT;
  v_elapsed BIGINT;
  v_start   BIGINT;   -- where the current level began
  v_next    BIGINT;   -- where the next one begins; NULL on the last
  v_target  BIGINT;
  v_payload JSONB := '{}'::jsonb;
  t         RECORD;
BEGIN
  v_error := public.tournament_begin(p_game_id, p_command_id);
  IF v_error = 'duplicate' THEN RETURN public.get_tournament_state(p_game_id); END IF;
  IF v_error IS NOT NULL THEN RETURN jsonb_build_object('error', v_error); END IF;
  SELECT * INTO t FROM public.tournaments WHERE game_id = p_game_id;
  IF t.state = 'finished' THEN
    RETURN jsonb_build_object('error', 'finished');
  END IF;
  IF t.version IS DISTINCT FROM p_expected_version THEN
    RETURN jsonb_build_object('error', 'version_conflict', 'version', t.version);
  END IF;
  v_elapsed := public.tournament_elapsed_ms(p_game_id);

  IF p_action = 'start' THEN
    IF t.state <> 'lobby' THEN
      RETURN jsonb_build_object('error', 'already_started');
    END IF;
    IF (SELECT COUNT(*) FROM public.game_players WHERE game_id = p_game_id) < 2 THEN
      RETURN jsonb_build_object('error', 'need_two_players');
    END IF;
    -- While still in the lobby, so the re-entry window check lets them in.
    INSERT INTO public.buy_ins (game_id, player_id, amount, created_by)
      SELECT p_game_id, gp.player_id, g.default_buy_in, auth.uid()
      FROM public.game_players gp JOIN public.games g ON g.id = gp.game_id
      WHERE gp.game_id = p_game_id;
    v_payload := jsonb_build_object('date_before',
      (SELECT date FROM public.games WHERE id = p_game_id));
    -- Planned for Thursday but played on Friday: it belongs to Friday's evening.
    UPDATE public.games SET date = (now() AT TIME ZONE 'UTC')::DATE WHERE id = p_game_id;
    UPDATE public.tournaments
      SET state = 'running', running_since = now(), elapsed_ms = 0, started_at = now()
      WHERE game_id = p_game_id;

  ELSIF p_action = 'pause' THEN
    IF t.state <> 'running' THEN
      RETURN jsonb_build_object('error', 'not_running');
    END IF;
    UPDATE public.tournaments
      SET state = 'paused', running_since = NULL, elapsed_ms = v_elapsed, paused_at = now()
      WHERE game_id = p_game_id;

  ELSIF p_action = 'resume' THEN
    IF t.state <> 'paused' THEN
      RETURN jsonb_build_object('error', 'not_paused');
    END IF;
    UPDATE public.tournaments
      SET state = 'running', running_since = now(), paused_at = NULL
      WHERE game_id = p_game_id;

  ELSIF p_action IN ('adjust', 'next', 'prev') THEN
    IF t.state = 'lobby' THEN
      RETURN jsonb_build_object('error', 'not_started');
    END IF;
    WITH bounds AS (
      SELECT (SUM(duration_sec) OVER (ORDER BY position) - duration_sec)::BIGINT * 1000 AS start_ms
      FROM public.tournament_levels WHERE game_id = p_game_id
    )
    SELECT MAX(start_ms) FILTER (WHERE start_ms <= v_elapsed),
           MIN(start_ms) FILTER (WHERE start_ms > v_elapsed),
           -- Just after a level began, "previous" means the one before it.
           COALESCE(MAX(start_ms) FILTER (WHERE start_ms < v_elapsed - 5000), 0)
      INTO v_start, v_next, v_target
      FROM bounds;
    IF p_action = 'next' THEN
      IF v_next IS NULL THEN
        RETURN jsonb_build_object('error', 'last_level');
      END IF;
      v_target := v_next;
    ELSIF p_action = 'adjust' THEN
      IF COALESCE(p_delta_sec, 0) = 0 OR abs(p_delta_sec) > 3600 THEN
        RETURN jsonb_build_object('error', 'invalid_delta');
      END IF;
      -- Stays inside the level: a minute added in its first seconds must not
      -- bring the previous blinds back.
      v_target := GREATEST(v_start, v_elapsed - p_delta_sec::BIGINT * 1000);
      IF v_next IS NOT NULL THEN
        v_target := LEAST(v_target, v_next);
      END IF;
    END IF;
    v_payload := jsonb_build_object('shift_ms', v_target - v_elapsed);
    UPDATE public.tournaments
      SET elapsed_ms = v_target,
          running_since = CASE WHEN t.state = 'running' THEN now() END
      WHERE game_id = p_game_id;
  ELSE
    RETURN jsonb_build_object('error', 'unknown_action');
  END IF;

  PERFORM public.tournament_log(p_game_id, p_command_id, p_action, v_payload);
  RETURN public.get_tournament_state(p_game_id);
END;
$$;

-- --------------------------------------------
-- Players. These take no version: two phones recording two different players
-- should both succeed, and the same player twice is refused by its own check.
--
-- Each event lists what happened per player, which is all undo needs:
--   action     out | rebuy | late | removed
--   buy_in     the buy_ins row added or removed
--   was_out    {seq, busted_at} if this entry brought the player back
--   slot       {seq, busted_at} the place in line they'd hold without it
-- --------------------------------------------

-- p_items: [{player_id, rebuy}], in the order they went out: the first one
-- finishes lowest. All of them are recorded, or none.
CREATE OR REPLACE FUNCTION public.bust_players(
  p_game_id UUID, p_command_id UUID, p_items JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_error  TEXT;
  v_event  BIGINT;
  v_seq    INTEGER;
  v_player UUID;
  v_amount INTEGER;
  v_buy_in public.buy_ins;
  v_log    JSONB := '[]'::jsonb;
  v_left   INTEGER;
  item     JSONB;
  t        RECORD;
BEGIN
  v_error := public.tournament_begin(p_game_id, p_command_id);
  IF v_error = 'duplicate' THEN RETURN public.get_tournament_state(p_game_id); END IF;
  IF v_error IS NOT NULL THEN RETURN jsonb_build_object('error', v_error); END IF;
  SELECT * INTO t FROM public.tournaments WHERE game_id = p_game_id;
  IF t.state NOT IN ('running', 'paused') THEN
    RETURN jsonb_build_object('error', CASE t.state WHEN 'lobby' THEN 'not_started' ELSE 'finished' END);
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RETURN jsonb_build_object('error', 'invalid_players');
  END IF;
  -- Somebody won the chips, so not everyone still in can go out on one hand.
  IF jsonb_array_length(p_items) >= public.tournament_players_left(p_game_id) THEN
    RETURN jsonb_build_object('error', 'last_player');
  END IF;

  SELECT default_buy_in INTO v_amount FROM public.games WHERE id = p_game_id;
  -- Above every place ever given, so undoing in any order never ties two.
  SELECT GREATEST(
      COALESCE((SELECT MAX(seq) FROM public.tournament_busts WHERE game_id = p_game_id), 0),
      COALESCE((SELECT MAX((p->'slot'->>'seq')::INTEGER)
                FROM public.tournament_events e, jsonb_array_elements(e.payload->'players') p
                WHERE e.game_id = p_game_id AND e.type = 'bust'), 0))
    INTO v_seq;

  FOR item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    v_player := (item->>'player_id')::UUID;
    v_seq := v_seq + 1;
    IF NOT EXISTS (
      SELECT 1 FROM public.game_players WHERE game_id = p_game_id AND player_id = v_player
    ) THEN
      RAISE EXCEPTION 'invalid_player';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.tournament_busts WHERE game_id = p_game_id AND player_id = v_player
    ) OR v_log @> jsonb_build_array(jsonb_build_object('player_id', v_player)) THEN
      RAISE EXCEPTION 'player_already_out';
    END IF;
    IF COALESCE((item->>'rebuy')::BOOLEAN, false) THEN
      INSERT INTO public.buy_ins (game_id, player_id, amount, created_by)
        VALUES (p_game_id, v_player, v_amount, auth.uid())
        RETURNING * INTO v_buy_in;
      v_log := v_log || jsonb_build_object(
        'player_id', v_player, 'action', 'rebuy', 'buy_in', to_jsonb(v_buy_in),
        'was_out', NULL, 'slot', jsonb_build_object('seq', v_seq, 'busted_at', now()));
    ELSE
      INSERT INTO public.tournament_busts (game_id, player_id, seq, busted_at, created_by)
        VALUES (p_game_id, v_player, v_seq, now(), auth.uid());
      v_log := v_log || jsonb_build_object(
        'player_id', v_player, 'action', 'out',
        'slot', jsonb_build_object('seq', v_seq, 'busted_at', now()));
    END IF;
  END LOOP;

  v_left := public.tournament_players_left(p_game_id);
  v_event := public.tournament_log(p_game_id, p_command_id, 'bust',
    jsonb_build_object('players', v_log));

  -- One left: the clock stops by itself while someone confirms the winner.
  IF v_left = 1 AND t.state = 'running' THEN
    UPDATE public.tournaments
      SET elapsed_ms = public.tournament_elapsed_ms(p_game_id),
          state = 'paused', running_since = NULL, paused_at = now()
      WHERE game_id = p_game_id;
    PERFORM public.tournament_log(p_game_id, NULL, 'pause',
      jsonb_build_object('auto', true, 'bust_event', v_event));
  END IF;
  RETURN public.get_tournament_state(p_game_id);
EXCEPTION
  WHEN raise_exception OR check_violation THEN
    RETURN jsonb_build_object('error', SQLERRM);
  WHEN data_exception THEN
    RETURN jsonb_build_object('error', 'invalid_players');
END;
$$;

-- One more entry: a re-entry for someone seated, or a late arrival.
CREATE OR REPLACE FUNCTION public.add_tournament_entry(
  p_game_id UUID, p_command_id UUID, p_player_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_error  TEXT;
  v_state  TEXT;
  v_late   BOOLEAN;
  v_out    JSONB;
  v_buy_in public.buy_ins;
BEGIN
  v_error := public.tournament_begin(p_game_id, p_command_id);
  IF v_error = 'duplicate' THEN RETURN public.get_tournament_state(p_game_id); END IF;
  IF v_error IS NOT NULL THEN RETURN jsonb_build_object('error', v_error); END IF;
  SELECT state INTO v_state FROM public.tournaments WHERE game_id = p_game_id;
  IF v_state NOT IN ('running', 'paused') THEN
    RETURN jsonb_build_object('error', CASE v_state WHEN 'lobby' THEN 'not_started' ELSE 'finished' END);
  END IF;
  IF public.player_group_id(p_player_id) IS DISTINCT FROM public.game_group_id(p_game_id) THEN
    RETURN jsonb_build_object('error', 'invalid_player');
  END IF;

  v_late := NOT EXISTS (
    SELECT 1 FROM public.game_players WHERE game_id = p_game_id AND player_id = p_player_id);
  IF v_late THEN
    INSERT INTO public.game_players (game_id, player_id) VALUES (p_game_id, p_player_id);
  END IF;
  INSERT INTO public.buy_ins (game_id, player_id, amount, created_by)
    SELECT p_game_id, p_player_id, default_buy_in, auth.uid() FROM public.games WHERE id = p_game_id
    RETURNING * INTO v_buy_in;
  DELETE FROM public.tournament_busts WHERE game_id = p_game_id AND player_id = p_player_id
    RETURNING jsonb_build_object('seq', seq, 'busted_at', busted_at) INTO v_out;

  PERFORM public.tournament_log(p_game_id, p_command_id,
    CASE WHEN v_late THEN 'late_entry' ELSE 'rebuy' END,
    jsonb_build_object('players', jsonb_build_array(jsonb_build_object(
      'player_id', p_player_id, 'action', CASE WHEN v_late THEN 'late' ELSE 'rebuy' END,
      'buy_in', to_jsonb(v_buy_in), 'was_out', v_out, 'slot', v_out))));
  RETURN public.get_tournament_state(p_game_id);
EXCEPTION
  WHEN check_violation THEN  -- the re-entry window closed
    RETURN jsonb_build_object('error', SQLERRM);
END;
$$;

-- The minus button: takes back a player's latest entry. If that entry is what
-- kept them in, they are out again, in the place they had.
CREATE OR REPLACE FUNCTION public.remove_tournament_entry(
  p_game_id UUID, p_command_id UUID, p_player_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_error  TEXT;
  v_slot   JSONB;
  v_buy_in public.buy_ins;
BEGIN
  v_error := public.tournament_begin(p_game_id, p_command_id);
  IF v_error = 'duplicate' THEN RETURN public.get_tournament_state(p_game_id); END IF;
  IF v_error IS NOT NULL THEN RETURN jsonb_build_object('error', v_error); END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.tournaments WHERE game_id = p_game_id AND state IN ('running', 'paused')
  ) THEN
    RETURN jsonb_build_object('error', 'not_active');
  END IF;
  IF NOT public.tournament_rebuy_open(p_game_id) THEN
    RETURN jsonb_build_object('error', 'rebuy_closed');
  END IF;
  IF (SELECT COUNT(*) FROM public.buy_ins
      WHERE game_id = p_game_id AND player_id = p_player_id) < 2 THEN
    RETURN jsonb_build_object('error', 'only_entry');
  END IF;

  -- The latest entry, by the order it was logged in.
  SELECT b.* INTO v_buy_in
    FROM public.buy_ins b
    LEFT JOIN LATERAL (
      SELECT MAX(e.id) AS event_id FROM public.tournament_events e
      WHERE e.game_id = p_game_id
        AND e.type IN ('bust', 'rebuy', 'late_entry')
        AND e.payload @> jsonb_build_object('players',
              jsonb_build_array(jsonb_build_object('buy_in', jsonb_build_object('id', b.id))))
    ) ev ON true
    WHERE b.game_id = p_game_id AND b.player_id = p_player_id
    ORDER BY ev.event_id DESC NULLS LAST, b.created_at DESC LIMIT 1;

  IF NOT EXISTS (
    SELECT 1 FROM public.tournament_busts WHERE game_id = p_game_id AND player_id = p_player_id
  ) THEN
    SELECT NULLIF(p->'slot', 'null'::jsonb) INTO v_slot
      FROM public.tournament_events e, jsonb_array_elements(e.payload->'players') p
      WHERE e.game_id = p_game_id AND e.type IN ('bust', 'rebuy')
        AND p->'buy_in'->>'id' = v_buy_in.id::TEXT;
  END IF;

  DELETE FROM public.buy_ins WHERE id = v_buy_in.id;
  IF v_slot IS NOT NULL THEN
    INSERT INTO public.tournament_busts (game_id, player_id, seq, busted_at, created_by)
      VALUES (p_game_id, p_player_id, (v_slot->>'seq')::INTEGER,
              (v_slot->>'busted_at')::TIMESTAMPTZ, auth.uid());
  END IF;
  IF public.tournament_players_left(p_game_id) < 1 THEN
    RAISE EXCEPTION 'last_player';
  END IF;

  PERFORM public.tournament_log(p_game_id, p_command_id, 'entry_removed',
    jsonb_build_object('players', jsonb_build_array(jsonb_build_object(
      'player_id', p_player_id, 'action', 'removed',
      'buy_in', to_jsonb(v_buy_in), 'slot', v_slot))));
  RETURN public.get_tournament_state(p_game_id);
EXCEPTION
  WHEN raise_exception THEN
    RETURN jsonb_build_object('error', SQLERRM);
END;
$$;

-- --------------------------------------------
-- Finish: confirms the winner. Results and transfers are then written by
-- close_game_atomic, as for cash, and checked by the trigger further down.
-- --------------------------------------------
CREATE OR REPLACE FUNCTION public.finish_tournament(p_game_id UUID, p_command_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_error TEXT;
  v_state TEXT;
BEGIN
  v_error := public.tournament_begin(p_game_id, p_command_id);
  IF v_error = 'duplicate' THEN RETURN public.get_tournament_state(p_game_id); END IF;
  IF v_error IS NOT NULL THEN RETURN jsonb_build_object('error', v_error); END IF;
  SELECT state INTO v_state FROM public.tournaments WHERE game_id = p_game_id;
  IF v_state = 'finished' THEN RETURN public.get_tournament_state(p_game_id); END IF;
  IF v_state = 'lobby' THEN RETURN jsonb_build_object('error', 'not_started'); END IF;
  IF public.tournament_players_left(p_game_id) <> 1 THEN
    RETURN jsonb_build_object('error', 'players_left');
  END IF;
  UPDATE public.tournaments
    SET elapsed_ms = public.tournament_elapsed_ms(p_game_id),
        running_since = NULL, paused_at = NULL, state = 'finished',
        -- It ended when the last player went out, not when someone confirmed.
        finished_at = (SELECT busted_at FROM public.tournament_busts
                       WHERE game_id = p_game_id ORDER BY seq DESC LIMIT 1)
    WHERE game_id = p_game_id;
  PERFORM public.tournament_log(p_game_id, p_command_id, 'finish');
  RETURN public.get_tournament_state(p_game_id);
END;
$$;

-- --------------------------------------------
-- Undo one logged action. Pause and resume have no undo: the opposite button
-- is it. An action on a player can be undone only while it is the latest one
-- on that player; otherwise 'has_later_action'.
-- --------------------------------------------
CREATE OR REPLACE FUNCTION public.undo_tournament_event(
  p_game_id UUID, p_command_id UUID, p_event_id BIGINT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_error  TEXT;
  v_player UUID;
  v_out    JSONB;
  v_row    public.buy_ins;
  v_last   RECORD;
  e        RECORD;
  t        RECORD;
  p        JSONB;
BEGIN
  v_error := public.tournament_begin(p_game_id, p_command_id);
  IF v_error = 'duplicate' THEN RETURN public.get_tournament_state(p_game_id); END IF;
  IF v_error IS NOT NULL THEN RETURN jsonb_build_object('error', v_error); END IF;
  SELECT * INTO t FROM public.tournaments WHERE game_id = p_game_id;
  SELECT * INTO e FROM public.tournament_events WHERE id = p_event_id AND game_id = p_game_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'event_not_found'); END IF;
  -- Someone else already took it back: that is what was asked for.
  IF e.undone_at IS NOT NULL THEN RETURN public.get_tournament_state(p_game_id); END IF;
  IF t.state = 'finished' AND e.type <> 'finish' THEN
    RETURN jsonb_build_object('error', 'finished');
  END IF;

  IF e.type IN ('bust', 'rebuy', 'late_entry', 'entry_removed') THEN
    IF EXISTS (
      SELECT 1
      FROM public.tournament_events l, jsonb_array_elements(l.payload->'players') lp
      WHERE l.game_id = p_game_id AND l.id > e.id AND l.undone_at IS NULL
        AND l.type IN ('bust', 'rebuy', 'late_entry', 'entry_removed')
        AND e.payload->'players' @> jsonb_build_array(jsonb_build_object('player_id', lp->'player_id'))
    ) THEN
      RETURN jsonb_build_object('error', 'has_later_action');
    END IF;

    FOR p IN SELECT value FROM jsonb_array_elements(e.payload->'players') LOOP
      v_player := (p->>'player_id')::UUID;
      IF p->>'action' = 'out' THEN
        DELETE FROM public.tournament_busts WHERE game_id = p_game_id AND player_id = v_player;

      ELSIF p->>'action' IN ('rebuy', 'late') THEN
        DELETE FROM public.buy_ins WHERE id = (p->'buy_in'->>'id')::UUID;
        v_out := NULLIF(p->'was_out', 'null'::jsonb);
        IF v_out IS NOT NULL THEN
          INSERT INTO public.tournament_busts (game_id, player_id, seq, busted_at, created_by)
            VALUES (p_game_id, v_player, (v_out->>'seq')::INTEGER,
                    (v_out->>'busted_at')::TIMESTAMPTZ, auth.uid());
        END IF;
        IF p->>'action' = 'late' THEN
          IF EXISTS (
            SELECT 1 FROM public.expenses x
            LEFT JOIN public.expense_participants xp ON xp.expense_id = x.id
            WHERE x.game_id = p_game_id AND v_player IN (x.paid_by_player_id, xp.player_id)
          ) THEN
            RAISE EXCEPTION 'player_in_expense';
          END IF;
          DELETE FROM public.game_players WHERE game_id = p_game_id AND player_id = v_player;
        END IF;

      ELSE  -- removed: put the entry back exactly as it was
        v_row := jsonb_populate_record(NULL::public.buy_ins, p->'buy_in');
        IF v_row.created_by IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_row.created_by) THEN
          v_row.created_by := NULL;
        END IF;
        PERFORM set_config('royal.tournament_undo', '1', true);
        INSERT INTO public.buy_ins SELECT v_row.*;
        PERFORM set_config('royal.tournament_undo', '', true);
        IF NULLIF(p->'slot', 'null'::jsonb) IS NOT NULL THEN
          DELETE FROM public.tournament_busts WHERE game_id = p_game_id AND player_id = v_player;
        END IF;
      END IF;
    END LOOP;

    IF public.tournament_players_left(p_game_id) < 1 THEN
      RAISE EXCEPTION 'last_player';
    END IF;

    -- If this bust is what stopped the clock, and nothing touched it since,
    -- the clock runs again.
    IF e.type = 'bust' AND t.state = 'paused' THEN
      SELECT * INTO v_last FROM public.tournament_events
        WHERE game_id = p_game_id AND type IN ('pause', 'resume') ORDER BY id DESC LIMIT 1;
      IF v_last.type = 'pause' AND (v_last.payload->>'bust_event')::BIGINT = e.id THEN
        UPDATE public.tournaments
          SET state = 'running', running_since = now(), paused_at = NULL
          WHERE game_id = p_game_id;
        PERFORM public.tournament_log(p_game_id, NULL, 'resume', jsonb_build_object('auto', true));
      END IF;
    END IF;

  ELSIF e.type IN ('adjust', 'next', 'prev') THEN
    UPDATE public.tournaments
      SET elapsed_ms = GREATEST(0, public.tournament_elapsed_ms(p_game_id)
                                   - (e.payload->>'shift_ms')::BIGINT),
          running_since = CASE WHEN t.state = 'running' THEN now() END
      WHERE game_id = p_game_id;

  ELSIF e.type = 'settings' THEN
    IF NOT public.tournament_is_host(p_game_id) THEN
      RETURN jsonb_build_object('error', 'host_only');
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.tournament_events l
      WHERE l.game_id = p_game_id AND l.id > e.id AND l.undone_at IS NULL AND l.type = 'settings'
    ) THEN
      RETURN jsonb_build_object('error', 'has_later_action');
    END IF;
    PERFORM public.tournament_apply_settings(p_game_id, e.payload->'before');

  ELSIF e.type = 'start' THEN
    -- Back to the lobby only if nothing happened yet.
    IF EXISTS (
      SELECT 1 FROM public.tournament_events l
      WHERE l.game_id = p_game_id AND l.id > e.id AND l.undone_at IS NULL AND l.type <> 'undo'
    ) THEN
      RETURN jsonb_build_object('error', 'has_later_action');
    END IF;
    DELETE FROM public.buy_ins WHERE game_id = p_game_id;
    UPDATE public.tournaments
      SET state = 'lobby', running_since = NULL, elapsed_ms = 0, started_at = NULL, paused_at = NULL
      WHERE game_id = p_game_id;
    UPDATE public.games SET date = (e.payload->>'date_before')::DATE WHERE id = p_game_id;

  ELSIF e.type = 'finish' THEN
    -- Waits paused, as it was when the last player went out.
    UPDATE public.tournaments
      SET state = 'paused', paused_at = COALESCE(finished_at, now()), finished_at = NULL
      WHERE game_id = p_game_id;

  ELSE
    RETURN jsonb_build_object('error', 'not_undoable');
  END IF;

  UPDATE public.tournament_events SET undone_at = now(), undone_by = auth.uid() WHERE id = e.id;
  PERFORM public.tournament_log(p_game_id, p_command_id, 'undo', jsonb_build_object('event_id', e.id));
  RETURN public.get_tournament_state(p_game_id);
EXCEPTION
  WHEN raise_exception OR check_violation THEN
    RETURN jsonb_build_object('error', SQLERRM);
END;
$$;

-- --------------------------------------------
-- Closing: the phone works out expenses and transfers, as for cash, but what
-- each player paid and won must be exactly what the tournament says.
-- --------------------------------------------
CREATE OR REPLACE FUNCTION public.check_tournament_close()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prizes INTEGER[];
BEGIN
  IF NEW.kind <> 'tournament' OR NEW.status <> 'closed' OR OLD.status = 'closed' THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.tournaments WHERE game_id = NEW.id AND state = 'finished'
  ) THEN
    RAISE EXCEPTION 'tournament_not_finished' USING ERRCODE = 'check_violation';
  END IF;
  v_prizes := public.tournament_prizes(NEW.id);
  IF EXISTS (
    SELECT 1 FROM (
      SELECT gp.player_id,
             (SELECT COALESCE(SUM(b.amount), 0) FROM public.buy_ins b
              WHERE b.game_id = NEW.id AND b.player_id = gp.player_id) AS paid,
             -- The winner has no bust row and comes first.
             COALESCE(v_prizes[ROW_NUMBER() OVER (ORDER BY x.seq DESC NULLS FIRST)], 0) AS prize
      FROM public.game_players gp
      LEFT JOIN public.tournament_busts x ON x.game_id = gp.game_id AND x.player_id = gp.player_id
      WHERE gp.game_id = NEW.id
    ) want
    FULL JOIN (SELECT * FROM public.game_results WHERE game_id = NEW.id) r
      ON r.player_id = want.player_id
    WHERE r.total_buy_in IS DISTINCT FROM want.paid
       OR r.cash_out IS DISTINCT FROM want.prize
       OR r.game_net IS DISTINCT FROM want.prize - want.paid
  ) THEN
    RAISE EXCEPTION 'tournament_results_mismatch' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_check_tournament_close ON public.games;
CREATE TRIGGER trg_check_tournament_close
  BEFORE UPDATE OF status ON public.games
  FOR EACH ROW EXECUTE FUNCTION public.check_tournament_close();

-- --------------------------------------------
-- Televisions
-- --------------------------------------------

-- Called by the TV, signed out. With no key it registers a new TV and returns
-- its key, once. With a key it gives that TV a fresh code. Codes last five
-- minutes and work once.
CREATE OR REPLACE FUNCTION public.create_tv_pairing(p_device_token TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_token  TEXT := p_device_token;
  v_secret UUID := gen_random_uuid();
  v_code   TEXT;
  tv       public.tv_displays;
BEGIN
  -- Frees expired codes, and forgets screens that were closed without pairing
  -- (an open one polls, which keeps last_seen_at fresh).
  DELETE FROM public.tv_displays
    WHERE group_id IS NULL AND last_seen_at < now() - INTERVAL '10 minutes';
  UPDATE public.tv_displays SET pair_code = NULL, pair_secret = NULL, pair_expires_at = NULL
    WHERE pair_expires_at < now();

  IF v_token IS NOT NULL THEN
    SELECT * INTO tv FROM public.tv_displays
      WHERE device_token_hash = encode(sha256(convert_to(v_token, 'UTF8')), 'hex');
    IF tv.group_id IS NOT NULL THEN
      RETURN jsonb_build_object('status', 'paired');
    END IF;
  END IF;
  -- Anyone can call this, so what is waiting at once is bounded.
  IF tv.id IS NULL AND
     (SELECT COUNT(*) FROM public.tv_displays WHERE group_id IS NULL) >= 3000 THEN
    RETURN jsonb_build_object('error', 'busy');
  END IF;
  IF tv.id IS NULL THEN
    -- Two random UUIDs: 244 random bits.
    v_token := replace(gen_random_uuid()::TEXT || gen_random_uuid()::TEXT, '-', '');
    INSERT INTO public.tv_displays (device_token_hash)
      VALUES (encode(sha256(convert_to(v_token, 'UTF8')), 'hex')) RETURNING * INTO tv;
  END IF;

  FOR i IN 1..40 LOOP
    v_code := lpad((('x' || substr(md5(gen_random_uuid()::TEXT), 1, 7))::BIT(28)::INTEGER % 10000)::TEXT, 4, '0');
    BEGIN
      UPDATE public.tv_displays
        SET pair_code = v_code, pair_secret = v_secret,
            pair_expires_at = now() + INTERVAL '5 minutes', last_seen_at = now()
        WHERE id = tv.id;
      RETURN jsonb_build_object('status', 'unpaired', 'device_token', v_token,
        'code', v_code, 'secret', v_secret, 'expires_in_sec', 300);
    EXCEPTION WHEN unique_violation THEN
      NULL;  -- taken: draw another
    END;
  END LOOP;
  RETURN jsonb_build_object('error', 'busy');
END;
$$;

-- Called by a phone: p_code is the four digits, or what the QR code carries.
CREATE OR REPLACE FUNCTION public.claim_tv(p_code TEXT, p_game_id UUID, p_name TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid     UUID := auth.uid();
  v_group UUID := public.game_group_id(p_game_id);
  v_id    UUID;
BEGIN
  IF uid IS NULL THEN RETURN jsonb_build_object('error', 'not_authenticated'); END IF;
  IF NOT public.is_group_member(v_group) THEN
    RETURN jsonb_build_object('error', 'not_group_member');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.tournaments WHERE game_id = p_game_id AND state <> 'finished'
  ) THEN
    RETURN jsonb_build_object('error', 'not_active');
  END IF;
  -- One guess at a time per user, so parallel calls can't slip past the count.
  PERFORM pg_advisory_xact_lock(hashtextextended('claim_tv:' || uid::TEXT, 0));
  DELETE FROM public.tv_claim_failures WHERE created_at < now() - INTERVAL '10 minutes';
  IF (SELECT COUNT(*) FROM public.tv_claim_failures WHERE user_id = uid) >= 10 THEN
    RETURN jsonb_build_object('error', 'too_many_attempts');
  END IF;

  UPDATE public.tv_displays
    SET group_id = v_group, game_id = p_game_id,
        name = left(COALESCE(NULLIF(trim(p_name), ''), 'TV'), 40),
        pair_code = NULL, pair_secret = NULL, pair_expires_at = NULL
    WHERE group_id IS NULL AND pair_expires_at > now()
      AND (pair_code = trim(p_code) OR pair_secret::TEXT = lower(trim(p_code)))
    RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    INSERT INTO public.tv_claim_failures (user_id) VALUES (uid);
    RETURN jsonb_build_object('error', 'invalid_code');
  END IF;
  RETURN jsonb_build_object('success', true, 'tv_id', v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.list_group_tvs(p_group_id UUID)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', id, 'name', name, 'game_id', game_id, 'last_seen_at', last_seen_at
         ) ORDER BY last_seen_at DESC), '[]'::jsonb)
  FROM public.tv_displays
  WHERE group_id = p_group_id AND public.is_group_member(p_group_id);
$$;

-- p_game_id NULL sends the TV back to its waiting screen.
CREATE OR REPLACE FUNCTION public.show_on_tv(p_tv_id UUID, p_game_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_group UUID;
BEGIN
  SELECT group_id INTO v_group FROM public.tv_displays WHERE id = p_tv_id;
  IF v_group IS NULL OR NOT public.is_group_member(v_group) THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;
  IF p_game_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.tournaments t JOIN public.games g ON g.id = t.game_id
    WHERE t.game_id = p_game_id AND g.group_id = v_group AND t.state <> 'finished'
  ) THEN
    RETURN jsonb_build_object('error', 'not_active');
  END IF;
  UPDATE public.tv_displays SET game_id = p_game_id WHERE id = p_tv_id;
  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.rename_tv(p_tv_id UUID, p_name TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF COALESCE(trim(p_name), '') = '' THEN
    RETURN jsonb_build_object('error', 'invalid_name');
  END IF;
  UPDATE public.tv_displays SET name = left(trim(p_name), 40)
    WHERE id = p_tv_id AND public.is_group_member(group_id);
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  RETURN jsonb_build_object('success', true);
END;
$$;

-- Its key stops working at once; the TV goes back to showing a code.
CREATE OR REPLACE FUNCTION public.revoke_tv(p_tv_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.tv_displays WHERE id = p_tv_id AND public.is_group_member(group_id);
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  RETURN jsonb_build_object('success', true);
END;
$$;

-- What a TV polls. No player names, ever; the pot only if the host chose to.
CREATE OR REPLACE FUNCTION public.get_tournament_display(p_device_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  tv public.tv_displays;
  t  RECORD;
BEGIN
  SELECT * INTO tv FROM public.tv_displays
    WHERE device_token_hash = encode(sha256(convert_to(p_device_token, 'UTF8')), 'hex');
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'unknown_device');
  END IF;
  -- Polled every two seconds, written at most once a minute.
  IF tv.last_seen_at < now() - INTERVAL '1 minute' THEN
    UPDATE public.tv_displays SET last_seen_at = now() WHERE id = tv.id;
  END IF;
  IF tv.group_id IS NULL THEN
    RETURN jsonb_build_object('status', 'unpaired',
      'code_expired', tv.pair_expires_at IS NULL OR tv.pair_expires_at <= now());
  END IF;

  SELECT tt.*, g.name INTO t
    FROM public.tournaments tt
    JOIN public.games g ON g.id = tt.game_id
    JOIN public.groups gr ON gr.id = g.group_id
    WHERE tt.game_id = tv.game_id AND tt.state <> 'finished' AND gr.archived_at IS NULL;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'waiting', 'tv_name', tv.name);
  END IF;

  RETURN jsonb_build_object(
    'status', 'show',
    'tv_name', tv.name,
    'server_now_ms', (EXTRACT(EPOCH FROM now()) * 1000)::BIGINT,
    'name', t.name,
    'state', t.state,
    'version', t.version,
    'elapsed_ms', public.tournament_elapsed_ms(t.game_id),
    'running', t.running_since IS NOT NULL,
    'scheduled_at', t.scheduled_at,
    'paused_at', t.paused_at,
    'starting_stack', t.starting_stack,
    'rebuy_close_ms', public.tournament_rebuy_close_ms(t.game_id),
    'players', (SELECT COUNT(*) FROM public.game_players WHERE game_id = t.game_id),
    'players_left', public.tournament_players_left(t.game_id),
    'entries', (SELECT COUNT(*) FROM public.buy_ins WHERE game_id = t.game_id),
    'pot', CASE WHEN t.show_pot_on_display THEN
      (SELECT COALESCE(SUM(amount), 0) FROM public.buy_ins WHERE game_id = t.game_id) END,
    'levels', (
      SELECT jsonb_agg(jsonb_build_object(
        'kind', l.kind, 'duration_sec', l.duration_sec,
        'small_blind', l.small_blind, 'big_blind', l.big_blind, 'ante', l.ante
      ) ORDER BY l.position)
      FROM public.tournament_levels l WHERE l.game_id = t.game_id)
  );
END;
$$;

-- --------------------------------------------
-- Who may call what. Supabase grants every new function to anon and
-- authenticated by default, so each one is closed first and then opened.
-- --------------------------------------------
DO $$
DECLARE
  f RECORD;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure AS sig, p.proname AS name
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN (
      'guard_tournament_rows', 'guard_tournament_game', 'check_tournament_buy_in',
      'check_tournament_close', 'tournament_elapsed_ms', 'tournament_rebuy_close_ms',
      'tournament_rebuy_open', 'tournament_replace_levels', 'tournament_prizes',
      'tournament_players_left', 'tournament_begin', 'tournament_log', 'tournament_is_host',
      'tournament_apply_settings', 'get_tournament_state', 'create_tournament',
      'update_tournament_settings', 'tournament_clock', 'bust_players',
      'add_tournament_entry', 'remove_tournament_entry', 'finish_tournament',
      'undo_tournament_event', 'create_tv_pairing', 'claim_tv', 'list_group_tvs',
      'show_on_tv', 'rename_tv', 'revoke_tv', 'get_tournament_display')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.sig);
    IF f.name IN ('create_tv_pairing', 'get_tournament_display') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO anon, authenticated', f.sig);
    ELSIF f.name IN (
      'get_tournament_state', 'create_tournament', 'update_tournament_settings',
      'tournament_clock', 'bust_players', 'add_tournament_entry', 'remove_tournament_entry',
      'finish_tournament', 'undo_tournament_event', 'claim_tv', 'list_group_tvs',
      'show_on_tv', 'rename_tv', 'revoke_tv')
    THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f.sig);
    END IF;
  END LOOP;
END $$;

-- The app reads these tables; it never writes them directly.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON
  public.tournaments, public.tournament_levels, public.tournament_busts, public.tournament_events
  FROM anon, authenticated;
REVOKE ALL ON public.tv_displays, public.tv_claim_failures FROM anon, authenticated;
