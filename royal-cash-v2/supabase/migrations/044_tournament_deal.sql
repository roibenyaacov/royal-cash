-- ============================================
-- 044: a tournament can end before one player has all the chips: those still
-- in split the prizes that are left, with or without naming a winner.
--
-- Additive. Without a deal everything is worked out exactly as in 041.
-- Safe to run again.
-- ============================================

-- {"prizes": [{"player_id": uuid, "amount": int}], "winner_id": uuid | null}
ALTER TABLE public.tournaments ADD COLUMN IF NOT EXISTS deal JSONB;

-- Taking the end back takes the deal back with it.
CREATE OR REPLACE FUNCTION public.clear_tournament_deal()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.deal := NULL;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_clear_tournament_deal ON public.tournaments;
CREATE TRIGGER trg_clear_tournament_deal
  BEFORE UPDATE ON public.tournaments
  FOR EACH ROW WHEN (NEW.state <> 'finished' AND NEW.deal IS NOT NULL)
  EXECUTE FUNCTION public.clear_tournament_deal();

-- As in 041, plus 'deal'.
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
    -- How the last ones split the money, when they did: who got what, and who won.
    'deal', t.deal,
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
-- Ends it with a deal. What is split is the prizes of the places still open:
-- whoever is already out keeps the prize of their place.
-- --------------------------------------------
CREATE OR REPLACE FUNCTION public.finish_tournament_deal(
  p_game_id UUID, p_command_id UUID, p_prizes JSONB, p_winner_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_error  TEXT;
  v_state  TEXT;
  v_left   INTEGER;
  v_prizes INTEGER[];
  v_deal   JSONB;
BEGIN
  v_error := public.tournament_begin(p_game_id, p_command_id);
  IF v_error = 'duplicate' THEN RETURN public.get_tournament_state(p_game_id); END IF;
  IF v_error IS NOT NULL THEN RETURN jsonb_build_object('error', v_error); END IF;
  SELECT state INTO v_state FROM public.tournaments WHERE game_id = p_game_id;
  IF v_state NOT IN ('running', 'paused') THEN
    RETURN jsonb_build_object('error', CASE v_state WHEN 'lobby' THEN 'not_started' ELSE 'finished' END);
  END IF;
  v_left := public.tournament_players_left(p_game_id);
  IF v_left < 2 OR p_prizes IS NULL OR jsonb_typeof(p_prizes) <> 'array'
     OR jsonb_array_length(p_prizes) <> v_left THEN
    RETURN jsonb_build_object('error', 'deal_changed');
  END IF;

  SELECT jsonb_agg(jsonb_build_object(
           'player_id', (d->>'player_id')::UUID, 'amount', (d->>'amount')::INTEGER) ORDER BY ord)
    INTO v_deal FROM jsonb_array_elements(p_prizes) WITH ORDINALITY u(d, ord);

  -- Exactly those still in, each once.
  IF (SELECT COUNT(DISTINCT gp.player_id)
      FROM jsonb_array_elements(v_deal) d
      JOIN public.game_players gp
        ON gp.game_id = p_game_id AND gp.player_id = (d->>'player_id')::UUID
      WHERE NOT EXISTS (SELECT 1 FROM public.tournament_busts b
                        WHERE b.game_id = p_game_id AND b.player_id = gp.player_id)) <> v_left THEN
    RETURN jsonb_build_object('error', 'deal_changed');
  END IF;
  IF p_winner_id IS NOT NULL AND NOT v_deal @> jsonb_build_array(jsonb_build_object('player_id', p_winner_id)) THEN
    RETURN jsonb_build_object('error', 'invalid_deal');
  END IF;

  v_prizes := public.tournament_prizes(p_game_id);
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_deal) d
             WHERE d->>'amount' IS NULL OR (d->>'amount')::INTEGER < 0)
     OR (SELECT SUM((d->>'amount')::BIGINT) FROM jsonb_array_elements(v_deal) d)
        <> (SELECT COALESCE(SUM(x), 0) FROM unnest(v_prizes[1:v_left]) x) THEN
    RETURN jsonb_build_object('error', 'deal_mismatch');
  END IF;

  UPDATE public.tournaments
    SET elapsed_ms = public.tournament_elapsed_ms(p_game_id),
        running_since = NULL, state = 'finished',
        -- Paused to work out the deal: play ended when the clock stopped.
        finished_at = COALESCE(paused_at, now()), paused_at = NULL,
        deal = jsonb_build_object('prizes', v_deal, 'winner_id', p_winner_id)
    WHERE game_id = p_game_id;
  PERFORM public.tournament_log(p_game_id, p_command_id, 'finish', jsonb_build_object('deal', true));
  RETURN public.get_tournament_state(p_game_id);
EXCEPTION
  WHEN invalid_text_representation OR numeric_value_out_of_range THEN
    RETURN jsonb_build_object('error', 'invalid_deal');
END;
$$;

-- As in 041, but those who split the money must have exactly what they agreed on.
CREATE OR REPLACE FUNCTION public.check_tournament_close()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prizes INTEGER[];
  v_deal   JSONB;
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
  SELECT deal INTO v_deal FROM public.tournaments WHERE game_id = NEW.id;
  IF EXISTS (
    SELECT 1 FROM (
      SELECT gp.player_id,
             (SELECT COALESCE(SUM(b.amount), 0) FROM public.buy_ins b
              WHERE b.game_id = NEW.id AND b.player_id = gp.player_id) AS paid,
             -- Whoever has no bust row comes first: the winner, or those who
             -- split the money, who get what they agreed on.
             CASE WHEN v_deal IS NOT NULL AND x.player_id IS NULL THEN
               (SELECT (d->>'amount')::INTEGER FROM jsonb_array_elements(v_deal->'prizes') d
                WHERE (d->>'player_id')::UUID = gp.player_id)
             ELSE
               COALESCE(v_prizes[ROW_NUMBER() OVER (ORDER BY x.seq DESC NULLS FIRST)], 0)
             END AS prize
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

-- Supabase opens every new function to everyone, so close first.
REVOKE ALL ON FUNCTION public.clear_tournament_deal() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_tournament_state(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.check_tournament_close() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finish_tournament_deal(UUID, UUID, JSONB, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_tournament_state(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.finish_tournament_deal(UUID, UUID, JSONB, UUID) TO authenticated;
