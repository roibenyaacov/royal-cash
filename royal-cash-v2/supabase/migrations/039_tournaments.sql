-- ============================================
-- 039 — Home tournaments
--
-- Additive only: one new column with a default on games, four new tables,
-- new functions and one trigger that acts only on tournament games. Cash
-- tables and every existing function behave exactly as before.
--
-- Money reuses the cash model on purpose: every entry and re-entry is an
-- ordinary buy_ins row (amount = the tournament buy-in), and at the end the
-- prizes are written as cash-outs through the existing close_game_atomic.
-- So pot, results, settlements, expenses and the WhatsApp summary all work
-- unchanged.
--
-- The clock is never written per second. The server keeps the play time
-- banked so far (elapsed_ms) and when the clock last started running
-- (running_since); every reader derives the level from that and now().
--
-- Idempotent: safe to re-run.
-- ============================================

ALTER TABLE public.games
  ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'cash';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'games_kind_check'
  ) THEN
    ALTER TABLE public.games
      ADD CONSTRAINT games_kind_check CHECK (kind IN ('cash', 'tournament'));
  END IF;
END $$;

-- --------------------------------------------
-- Tables
-- --------------------------------------------
CREATE TABLE IF NOT EXISTS public.tournaments (
  game_id            UUID PRIMARY KEY REFERENCES public.games(id) ON DELETE CASCADE,
  starting_stack     INTEGER NOT NULL CHECK (starting_stack > 0),
  -- Re-entry and late entry stay open until the end of this level number
  -- (counting play levels only, not breaks). NULL = no re-entry.
  rebuy_until_level  INTEGER CHECK (rebuy_until_level IS NULL OR rebuy_until_level > 0),
  -- NULL = automatic by number of players.
  payout_percents    INTEGER[],
  state              TEXT NOT NULL DEFAULT 'lobby'
                       CHECK (state IN ('lobby', 'running', 'paused', 'finished')),
  running_since      TIMESTAMPTZ,
  elapsed_ms         BIGINT NOT NULL DEFAULT 0 CHECK (elapsed_ms >= 0),
  version            INTEGER NOT NULL DEFAULT 0,
  display_token      TEXT UNIQUE,
  show_pot_on_display BOOLEAN NOT NULL DEFAULT false,
  created_by         UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.tournament_levels (
  game_id      UUID NOT NULL REFERENCES public.tournaments(game_id) ON DELETE CASCADE,
  position     INTEGER NOT NULL CHECK (position >= 0),
  kind         TEXT NOT NULL CHECK (kind IN ('level', 'break')),
  duration_sec INTEGER NOT NULL CHECK (duration_sec > 0),
  small_blind  INTEGER CHECK (small_blind IS NULL OR small_blind > 0),
  big_blind    INTEGER CHECK (big_blind IS NULL OR big_blind > 0),
  ante         INTEGER CHECK (ante IS NULL OR ante >= 0),
  PRIMARY KEY (game_id, position),
  CHECK (
    (kind = 'break' AND small_blind IS NULL AND big_blind IS NULL)
    OR (kind = 'level' AND small_blind IS NOT NULL AND big_blind IS NOT NULL
        AND small_blind <= big_blind)
  )
);

-- One row per player currently out. A re-entry deletes the row, so the
-- table always says who is out right now; finishing order is busted_at.
CREATE TABLE IF NOT EXISTS public.tournament_busts (
  game_id    UUID NOT NULL REFERENCES public.tournaments(game_id) ON DELETE CASCADE,
  player_id  UUID NOT NULL REFERENCES public.players(id),
  busted_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  PRIMARY KEY (game_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_tournament_busts_game
  ON public.tournament_busts(game_id, busted_at);

-- Delete events must carry game_id for filtered realtime subscriptions.
ALTER TABLE public.tournament_busts REPLICA IDENTITY FULL;

-- --------------------------------------------
-- RLS: members read; writes go through the functions below, except busts,
-- which any member may add or remove while the game is active (like buy-ins).
-- --------------------------------------------
ALTER TABLE public.tournaments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournament_levels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tournament_busts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tournaments_select ON public.tournaments;
CREATE POLICY tournaments_select ON public.tournaments FOR SELECT
  USING (public.is_group_member(public.game_group_id(game_id)));

DROP POLICY IF EXISTS tournament_levels_select ON public.tournament_levels;
CREATE POLICY tournament_levels_select ON public.tournament_levels FOR SELECT
  USING (public.is_group_member(public.game_group_id(game_id)));

DROP POLICY IF EXISTS tournament_busts_select ON public.tournament_busts;
CREATE POLICY tournament_busts_select ON public.tournament_busts FOR SELECT
  USING (public.is_group_member(public.game_group_id(game_id)));

DROP POLICY IF EXISTS tournament_busts_insert ON public.tournament_busts;
CREATE POLICY tournament_busts_insert ON public.tournament_busts FOR INSERT
  WITH CHECK (
    public.is_group_member(public.game_group_id(game_id))
    AND EXISTS (SELECT 1 FROM public.games g WHERE g.id = game_id AND g.status = 'active')
  );

DROP POLICY IF EXISTS tournament_busts_delete ON public.tournament_busts;
CREATE POLICY tournament_busts_delete ON public.tournament_busts FOR DELETE
  USING (
    public.is_group_member(public.game_group_id(game_id))
    AND EXISTS (SELECT 1 FROM public.games g WHERE g.id = game_id AND g.status = 'active')
  );

-- --------------------------------------------
-- Clock helpers
-- --------------------------------------------
CREATE OR REPLACE FUNCTION public.tournament_elapsed_ms(p_game_id UUID)
RETURNS BIGINT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT t.elapsed_ms
       + CASE WHEN t.running_since IS NULL THEN 0
              ELSE (EXTRACT(EPOCH FROM (now() - t.running_since)) * 1000)::BIGINT END
  FROM public.tournaments t
  WHERE t.game_id = p_game_id;
$$;

-- Play time (ms) at which re-entry closes: the end of the N-th play level.
-- NULL when re-entry is off; past the end of the schedule when N is beyond it.
CREATE OR REPLACE FUNCTION public.tournament_rebuy_close_ms(p_game_id UUID)
RETURNS BIGINT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH t AS (
    SELECT rebuy_until_level FROM public.tournaments WHERE game_id = p_game_id
  ),
  numbered AS (
    SELECT l.position, l.kind, l.duration_sec,
           SUM(CASE WHEN l.kind = 'level' THEN 1 ELSE 0 END)
             OVER (ORDER BY l.position) AS level_no
    FROM public.tournament_levels l
    WHERE l.game_id = p_game_id
  )
  -- Ends with the N-th play level itself, so a break right after it is
  -- already closed (re-entry closes as the break starts).
  SELECT CASE
    WHEN (SELECT rebuy_until_level FROM t) IS NULL THEN NULL
    ELSE COALESCE((
      SELECT SUM(n.duration_sec)::BIGINT * 1000
      FROM numbered n
      WHERE n.position <= (
        SELECT MAX(n2.position) FROM numbered n2
        WHERE n2.kind = 'level'
          AND n2.level_no = (SELECT rebuy_until_level FROM t)
      )
    ), 9223372036854775807)
  END;
$$;

CREATE OR REPLACE FUNCTION public.tournament_rebuy_open(p_game_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_state TEXT;
  v_close BIGINT;
BEGIN
  SELECT state INTO v_state FROM public.tournaments WHERE game_id = p_game_id;
  IF v_state IS NULL OR v_state = 'finished' THEN
    RETURN false;
  END IF;
  IF v_state = 'lobby' THEN
    RETURN true;
  END IF;
  v_close := public.tournament_rebuy_close_ms(p_game_id);
  RETURN v_close IS NOT NULL AND public.tournament_elapsed_ms(p_game_id) < v_close;
END;
$$;

-- A buy-in on a tournament must be the tournament's buy-in and inside the
-- re-entry window. Cash games pass straight through.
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
  IF NOT public.tournament_rebuy_open(NEW.game_id) THEN
    RAISE EXCEPTION 'tournament_rebuy_closed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_check_tournament_buy_in ON public.buy_ins;
CREATE TRIGGER trg_check_tournament_buy_in
  BEFORE INSERT ON public.buy_ins
  FOR EACH ROW EXECUTE FUNCTION public.check_tournament_buy_in();

-- --------------------------------------------
-- Levels validation (shared by create and edit)
-- --------------------------------------------
CREATE OR REPLACE FUNCTION public.tournament_replace_levels(p_game_id UUID, p_levels JSONB)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF jsonb_typeof(p_levels) <> 'array' OR jsonb_array_length(p_levels) = 0
     OR jsonb_array_length(p_levels) > 60 THEN
    RAISE EXCEPTION 'invalid_levels' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_levels) e WHERE e->>'kind' = 'level'
  ) THEN
    RAISE EXCEPTION 'invalid_levels' USING ERRCODE = 'check_violation';
  END IF;

  DELETE FROM public.tournament_levels WHERE game_id = p_game_id;
  INSERT INTO public.tournament_levels
    (game_id, position, kind, duration_sec, small_blind, big_blind, ante)
  SELECT p_game_id,
         (e.ord - 1)::INTEGER,
         e.val->>'kind',
         (e.val->>'duration_sec')::INTEGER,
         NULLIF(e.val->>'small_blind', '')::INTEGER,
         NULLIF(e.val->>'big_blind', '')::INTEGER,
         NULLIF(e.val->>'ante', '')::INTEGER
  FROM jsonb_array_elements(p_levels) WITH ORDINALITY AS e(val, ord);
END;
$$;

REVOKE ALL ON FUNCTION public.tournament_replace_levels(UUID, JSONB) FROM PUBLIC, anon, authenticated;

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
  t RECORD;
BEGIN
  IF NOT public.is_group_member(public.game_group_id(p_game_id)) THEN
    RETURN jsonb_build_object('error', 'not_group_member');
  END IF;
  SELECT * INTO t FROM public.tournaments WHERE game_id = p_game_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;

  RETURN jsonb_build_object(
    'server_now_ms', (EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::BIGINT,
    'state', t.state,
    'elapsed_ms', public.tournament_elapsed_ms(p_game_id),
    'running', t.running_since IS NOT NULL,
    'version', t.version,
    'starting_stack', t.starting_stack,
    'rebuy_until_level', t.rebuy_until_level,
    'rebuy_close_ms', public.tournament_rebuy_close_ms(p_game_id),
    'payout_percents', to_jsonb(t.payout_percents),
    'display_token', t.display_token,
    'show_pot_on_display', t.show_pot_on_display,
    'created_by', t.created_by,
    'levels', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'kind', l.kind, 'duration_sec', l.duration_sec,
        'small_blind', l.small_blind, 'big_blind', l.big_blind, 'ante', l.ante
      ) ORDER BY l.position)
      FROM public.tournament_levels l WHERE l.game_id = p_game_id
    ), '[]'::jsonb),
    'busts', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'player_id', b.player_id, 'busted_at', b.busted_at
      ) ORDER BY b.busted_at)
      FROM public.tournament_busts b WHERE b.game_id = p_game_id
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_tournament_state(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_tournament_state(UUID) TO authenticated;

-- --------------------------------------------
-- Create (atomic: game + tournament + levels + seated players)
-- --------------------------------------------
CREATE OR REPLACE FUNCTION public.create_tournament(
  p_group_id          UUID,
  p_name              TEXT,
  p_buy_in            INTEGER,
  p_starting_stack    INTEGER,
  p_rebuy_until_level INTEGER,
  p_payout_percents   INTEGER[],
  p_levels            JSONB,
  p_player_ids        UUID[]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid UUID := auth.uid();
  v_game_id UUID;
BEGIN
  IF uid IS NULL THEN
    RETURN jsonb_build_object('error', 'not_authenticated');
  END IF;
  IF NOT public.is_group_member(p_group_id) THEN
    RETURN jsonb_build_object('error', 'not_group_member');
  END IF;
  IF COALESCE(trim(p_name), '') = '' OR p_buy_in IS NULL OR p_buy_in <= 0
     OR p_starting_stack IS NULL OR p_starting_stack <= 0 THEN
    RETURN jsonb_build_object('error', 'invalid_settings');
  END IF;
  IF p_payout_percents IS NOT NULL AND (
       (SELECT SUM(x) FROM unnest(p_payout_percents) x) <> 100
       OR EXISTS (SELECT 1 FROM unnest(p_payout_percents) x WHERE x <= 0)
     ) THEN
    RETURN jsonb_build_object('error', 'invalid_payouts');
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(COALESCE(p_player_ids, '{}')) pid
    WHERE public.player_group_id(pid) IS DISTINCT FROM p_group_id
  ) THEN
    RETURN jsonb_build_object('error', 'invalid_player');
  END IF;

  INSERT INTO public.games (group_id, name, default_buy_in, currency, status, created_by, kind)
    VALUES (p_group_id, trim(p_name), p_buy_in, 'ILS', 'active', uid, 'tournament')
    RETURNING id INTO v_game_id;

  INSERT INTO public.tournaments (game_id, starting_stack, rebuy_until_level, payout_percents, created_by)
    VALUES (v_game_id, p_starting_stack, p_rebuy_until_level, p_payout_percents, uid);

  PERFORM public.tournament_replace_levels(v_game_id, p_levels);

  INSERT INTO public.game_players (game_id, player_id)
    SELECT v_game_id, pid FROM unnest(COALESCE(p_player_ids, '{}')) pid
    ON CONFLICT (game_id, player_id) DO NOTHING;

  RETURN jsonb_build_object('success', true, 'game_id', v_game_id);
EXCEPTION
  WHEN check_violation THEN
    RETURN jsonb_build_object('error', SQLERRM);
END;
$$;

REVOKE ALL ON FUNCTION public.create_tournament(UUID, TEXT, INTEGER, INTEGER, INTEGER, INTEGER[], JSONB, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_tournament(UUID, TEXT, INTEGER, INTEGER, INTEGER, INTEGER[], JSONB, UUID[]) TO authenticated;

-- --------------------------------------------
-- Clock control: start | pause | resume | adjust | next | prev
-- Every call states the version it saw; a stale version is refused, so two
-- people tapping "next level" together advance it once.
-- --------------------------------------------
CREATE OR REPLACE FUNCTION public.tournament_clock(
  p_game_id          UUID,
  p_action           TEXT,
  p_expected_version INTEGER,
  p_delta_sec        INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid UUID := auth.uid();
  t RECORD;
  v_status TEXT;
  v_elapsed BIGINT;
  v_target BIGINT;
BEGIN
  IF uid IS NULL THEN
    RETURN jsonb_build_object('error', 'not_authenticated');
  END IF;
  IF NOT public.is_group_member(public.game_group_id(p_game_id)) THEN
    RETURN jsonb_build_object('error', 'not_group_member');
  END IF;

  SELECT * INTO t FROM public.tournaments WHERE game_id = p_game_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;
  SELECT status INTO v_status FROM public.games WHERE id = p_game_id;
  IF v_status <> 'active' OR t.state = 'finished' THEN
    RETURN jsonb_build_object('error', 'not_active');
  END IF;
  IF t.version <> p_expected_version THEN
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
    -- One entry for everyone seated who has none yet, while still in lobby
    -- so the re-entry window check lets them through.
    INSERT INTO public.buy_ins (game_id, player_id, amount, created_by)
      SELECT p_game_id, gp.player_id, g.default_buy_in, uid
      FROM public.game_players gp
      JOIN public.games g ON g.id = gp.game_id
      WHERE gp.game_id = p_game_id
        AND NOT EXISTS (
          SELECT 1 FROM public.buy_ins b
          WHERE b.game_id = p_game_id AND b.player_id = gp.player_id
        );
    UPDATE public.tournaments
      SET state = 'running', running_since = now(), elapsed_ms = 0
      WHERE game_id = p_game_id;

  ELSIF p_action = 'pause' THEN
    IF t.state <> 'running' THEN
      RETURN jsonb_build_object('error', 'not_running');
    END IF;
    UPDATE public.tournaments
      SET state = 'paused', running_since = NULL, elapsed_ms = v_elapsed
      WHERE game_id = p_game_id;

  ELSIF p_action = 'resume' THEN
    IF t.state <> 'paused' THEN
      RETURN jsonb_build_object('error', 'not_paused');
    END IF;
    UPDATE public.tournaments
      SET state = 'running', running_since = now()
      WHERE game_id = p_game_id;

  ELSIF p_action IN ('adjust', 'next', 'prev') THEN
    IF t.state = 'lobby' THEN
      RETURN jsonb_build_object('error', 'not_started');
    END IF;
    IF p_action = 'adjust' THEN
      v_target := GREATEST(0, v_elapsed - p_delta_sec::BIGINT * 1000);
    ELSE
      -- Level boundaries in play time.
      WITH bounds AS (
        SELECT SUM(duration_sec) OVER (ORDER BY position)::BIGINT * 1000 AS end_ms,
               (SUM(duration_sec) OVER (ORDER BY position) - duration_sec)::BIGINT * 1000 AS start_ms
        FROM public.tournament_levels WHERE game_id = p_game_id
      )
      SELECT CASE WHEN p_action = 'next'
                  THEN (SELECT MIN(end_ms) FROM bounds WHERE end_ms > v_elapsed)
                  ELSE COALESCE((SELECT MAX(start_ms) FROM bounds WHERE start_ms < v_elapsed - 5000), 0)
             END
        INTO v_target;
      IF v_target IS NULL THEN
        RETURN jsonb_build_object('error', 'last_level');
      END IF;
    END IF;
    UPDATE public.tournaments
      SET elapsed_ms = v_target,
          running_since = CASE WHEN t.state = 'running' THEN now() ELSE NULL END
      WHERE game_id = p_game_id;
  ELSE
    RETURN jsonb_build_object('error', 'unknown_action');
  END IF;

  UPDATE public.tournaments
    SET version = version + 1, updated_at = now()
    WHERE game_id = p_game_id;

  RETURN public.get_tournament_state(p_game_id);
END;
$$;

REVOKE ALL ON FUNCTION public.tournament_clock(UUID, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tournament_clock(UUID, TEXT, INTEGER, INTEGER) TO authenticated;

-- --------------------------------------------
-- Settings: structure, re-entry, payouts, display. Whoever opened the
-- tournament or the group owner. Past levels must stay as they were, so
-- editing never moves the clock backwards into a different blind.
-- --------------------------------------------
CREATE OR REPLACE FUNCTION public.update_tournament_settings(
  p_game_id           UUID,
  p_expected_version  INTEGER,
  p_levels            JSONB,
  p_rebuy_until_level INTEGER,
  p_payout_percents   INTEGER[],
  p_show_pot_on_display BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid UUID := auth.uid();
  t RECORD;
  v_owner UUID;
BEGIN
  IF uid IS NULL THEN
    RETURN jsonb_build_object('error', 'not_authenticated');
  END IF;
  SELECT * INTO t FROM public.tournaments WHERE game_id = p_game_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'not_found');
  END IF;
  SELECT gr.owner_id INTO v_owner
    FROM public.games g JOIN public.groups gr ON gr.id = g.group_id
    WHERE g.id = p_game_id;
  IF uid IS DISTINCT FROM t.created_by AND uid IS DISTINCT FROM v_owner THEN
    RETURN jsonb_build_object('error', 'host_only');
  END IF;
  IF t.state = 'finished' THEN
    RETURN jsonb_build_object('error', 'not_active');
  END IF;
  IF t.version <> p_expected_version THEN
    RETURN jsonb_build_object('error', 'version_conflict', 'version', t.version);
  END IF;
  IF p_payout_percents IS NOT NULL AND (
       (SELECT SUM(x) FROM unnest(p_payout_percents) x) <> 100
       OR EXISTS (SELECT 1 FROM unnest(p_payout_percents) x WHERE x <= 0)
     ) THEN
    RETURN jsonb_build_object('error', 'invalid_payouts');
  END IF;

  IF p_levels IS NOT NULL THEN
    PERFORM public.tournament_replace_levels(p_game_id, p_levels);
  END IF;

  UPDATE public.tournaments
    SET rebuy_until_level = p_rebuy_until_level,
        payout_percents = p_payout_percents,
        show_pot_on_display = COALESCE(p_show_pot_on_display, show_pot_on_display),
        version = version + 1,
        updated_at = now()
    WHERE game_id = p_game_id;

  RETURN public.get_tournament_state(p_game_id);
EXCEPTION
  WHEN check_violation THEN
    RETURN jsonb_build_object('error', SQLERRM);
END;
$$;

REVOKE ALL ON FUNCTION public.update_tournament_settings(UUID, INTEGER, JSONB, INTEGER, INTEGER[], BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_tournament_settings(UUID, INTEGER, JSONB, INTEGER, INTEGER[], BOOLEAN) TO authenticated;

-- --------------------------------------------
-- Re-entry: one more entry for a player, and back in if they were out.
-- --------------------------------------------
CREATE OR REPLACE FUNCTION public.tournament_rebuy(p_game_id UUID, p_player_id UUID, p_buy_in_id UUID DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid UUID := auth.uid();
  v_amount INTEGER;
BEGIN
  IF uid IS NULL THEN
    RETURN jsonb_build_object('error', 'not_authenticated');
  END IF;
  IF NOT public.is_group_member(public.game_group_id(p_game_id)) THEN
    RETURN jsonb_build_object('error', 'not_group_member');
  END IF;
  IF public.player_group_id(p_player_id) IS DISTINCT FROM public.game_group_id(p_game_id) THEN
    RETURN jsonb_build_object('error', 'invalid_player');
  END IF;
  IF NOT public.tournament_rebuy_open(p_game_id) THEN
    RETURN jsonb_build_object('error', 'tournament_rebuy_closed');
  END IF;
  SELECT default_buy_in INTO v_amount FROM public.games WHERE id = p_game_id AND status = 'active';
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'not_active');
  END IF;

  -- A client-chosen id makes a double tap or a retry insert only once.
  INSERT INTO public.buy_ins (id, game_id, player_id, amount, created_by)
    VALUES (COALESCE(p_buy_in_id, gen_random_uuid()), p_game_id, p_player_id, v_amount, uid)
    ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.game_players (game_id, player_id)
    VALUES (p_game_id, p_player_id)
    ON CONFLICT (game_id, player_id) DO NOTHING;
  DELETE FROM public.tournament_busts WHERE game_id = p_game_id AND player_id = p_player_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.tournament_rebuy(UUID, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tournament_rebuy(UUID, UUID, UUID) TO authenticated;

-- Close the tournament's clock; results are then written by close_game_atomic.
CREATE OR REPLACE FUNCTION public.finish_tournament(p_game_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('error', 'not_authenticated');
  END IF;
  IF NOT public.is_group_member(public.game_group_id(p_game_id)) THEN
    RETURN jsonb_build_object('error', 'not_group_member');
  END IF;
  UPDATE public.tournaments
    SET elapsed_ms = public.tournament_elapsed_ms(p_game_id),
        running_since = NULL,
        state = 'finished',
        display_token = NULL,
        version = version + 1,
        updated_at = now()
    WHERE game_id = p_game_id AND state <> 'finished';
  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.finish_tournament(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finish_tournament(UUID) TO authenticated;

-- --------------------------------------------
-- TV display: a short code anyone can open without signing in. It shows
-- the clock, blinds and player count only — no names, no money unless the
-- host turns the pot on. The code dies when the tournament finishes.
-- --------------------------------------------
CREATE OR REPLACE FUNCTION public.create_tournament_display_token(p_game_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_token TEXT;
  v_alphabet CONSTANT TEXT := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  i INTEGER;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_group_member(public.game_group_id(p_game_id)) THEN
    RETURN jsonb_build_object('error', 'not_group_member');
  END IF;
  SELECT display_token INTO v_token FROM public.tournaments
    WHERE game_id = p_game_id AND state <> 'finished';
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'not_active');
  END IF;
  IF v_token IS NOT NULL THEN
    RETURN jsonb_build_object('token', v_token);
  END IF;
  LOOP
    v_token := '';
    FOR i IN 1..6 LOOP
      v_token := v_token || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::INTEGER, 1);
    END LOOP;
    BEGIN
      UPDATE public.tournaments SET display_token = v_token WHERE game_id = p_game_id;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      -- try another code
    END;
  END LOOP;
  RETURN jsonb_build_object('token', v_token);
END;
$$;

REVOKE ALL ON FUNCTION public.create_tournament_display_token(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_tournament_display_token(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.revoke_tournament_display_token(p_game_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_group_member(public.game_group_id(p_game_id)) THEN
    RETURN jsonb_build_object('error', 'not_group_member');
  END IF;
  UPDATE public.tournaments SET display_token = NULL WHERE game_id = p_game_id;
  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_tournament_display_token(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_tournament_display_token(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_tournament_display(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  t RECORD;
  v_entries INTEGER;
  v_players INTEGER;
  v_out INTEGER;
  v_buy_in INTEGER;
BEGIN
  IF p_token IS NULL OR length(p_token) <> 6 THEN
    RETURN jsonb_build_object('error', 'invalid_token');
  END IF;
  SELECT * INTO t FROM public.tournaments WHERE display_token = upper(p_token);
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'invalid_token');
  END IF;

  SELECT default_buy_in INTO v_buy_in FROM public.games WHERE id = t.game_id;
  SELECT COUNT(*) INTO v_entries FROM public.buy_ins WHERE game_id = t.game_id;
  SELECT COUNT(*) INTO v_players FROM public.game_players WHERE game_id = t.game_id;
  SELECT COUNT(*) INTO v_out FROM public.tournament_busts WHERE game_id = t.game_id;

  RETURN jsonb_build_object(
    'server_now_ms', (EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::BIGINT,
    'name', (SELECT name FROM public.games WHERE id = t.game_id),
    'state', t.state,
    'elapsed_ms', public.tournament_elapsed_ms(t.game_id),
    'running', t.running_since IS NOT NULL,
    'version', t.version,
    'starting_stack', t.starting_stack,
    'rebuy_close_ms', public.tournament_rebuy_close_ms(t.game_id),
    'players', v_players,
    'players_left', v_players - v_out,
    'entries', v_entries,
    'pot', CASE WHEN t.show_pot_on_display THEN v_entries * v_buy_in ELSE NULL END,
    'levels', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'kind', l.kind, 'duration_sec', l.duration_sec,
        'small_blind', l.small_blind, 'big_blind', l.big_blind, 'ante', l.ante
      ) ORDER BY l.position)
      FROM public.tournament_levels l WHERE l.game_id = t.game_id
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_tournament_display(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_tournament_display(TEXT) TO anon, authenticated;

-- Internal helpers stay internal.
REVOKE ALL ON FUNCTION public.tournament_elapsed_ms(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.tournament_rebuy_close_ms(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.tournament_rebuy_open(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.check_tournament_buy_in() FROM PUBLIC, anon, authenticated;

-- --------------------------------------------
-- Realtime
-- --------------------------------------------
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['tournaments', 'tournament_levels', 'tournament_busts'] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    END IF;
  END LOOP;
END $$;
