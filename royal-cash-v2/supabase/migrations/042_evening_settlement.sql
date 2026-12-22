-- ============================================
-- One settlement for the whole evening.
--
-- An evening is every closed game of a group on the same games.date, in the
-- same currency. When a second one closes, one list of transfers replaces the
-- list each game had. It is kept on the game that closed last, in the existing
-- settlements table. No table or column is added and no stored row changes
-- until someone closes a game.
--
-- Idempotent: safe to re-run.
-- ============================================

-- The phone says which games it added up. If another one closed or reopened
-- meanwhile the call is refused, and it adds up again.
CREATE OR REPLACE FUNCTION public.settle_evening(
  p_game_id     UUID,    -- any game of the evening
  p_game_ids    UUID[],  -- the closed games the transfers were worked out from
  p_settlements JSONB    -- [{ from_player_id, to_player_id, amount }]
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_game   RECORD;
  v_ids    UUID[];
  v_holder UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('error', 'not_authenticated');
  END IF;
  SELECT group_id, date, currency INTO v_game FROM public.games WHERE id = p_game_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'game_not_found');
  END IF;
  IF NOT public.is_group_member(v_game.group_id) THEN
    RETURN jsonb_build_object('error', 'not_group_member');
  END IF;
  IF p_settlements IS NULL OR jsonb_typeof(p_settlements) <> 'array' THEN
    RETURN jsonb_build_object('error', 'invalid_settlements');
  END IF;

  -- Always in the same order, so two phones closing at once can't deadlock.
  PERFORM 1 FROM public.games
    WHERE group_id = v_game.group_id AND date = v_game.date AND currency = v_game.currency
    ORDER BY id FOR UPDATE;
  SELECT array_agg(id ORDER BY closed_at, id), (array_agg(id ORDER BY closed_at DESC, id DESC))[1]
    INTO v_ids, v_holder
    FROM public.games
    WHERE group_id = v_game.group_id AND date = v_game.date AND currency = v_game.currency
      AND status = 'closed';
  IF v_ids IS NULL OR NOT (v_ids @> p_game_ids AND p_game_ids @> v_ids) THEN
    RETURN jsonb_build_object('error', 'evening_changed');
  END IF;

  -- The transfers must be exactly what the saved results come to.
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_settlements) s
    WHERE (s->>'amount')::INTEGER <= 0 OR s->>'from_player_id' = s->>'to_player_id'
  ) OR EXISTS (
    SELECT 1 FROM (
      SELECT player_id, final_balance::BIGINT AS amount
        FROM public.game_results WHERE game_id = ANY (v_ids)
      UNION ALL
      SELECT (s->>'from_player_id')::UUID, (s->>'amount')::BIGINT
        FROM jsonb_array_elements(p_settlements) s
      UNION ALL
      SELECT (s->>'to_player_id')::UUID, -(s->>'amount')::BIGINT
        FROM jsonb_array_elements(p_settlements) s
    ) x GROUP BY player_id HAVING SUM(amount) <> 0
  ) THEN
    RETURN jsonb_build_object('error', 'settlements_mismatch');
  END IF;

  DELETE FROM public.settlements WHERE game_id = ANY (v_ids);
  INSERT INTO public.settlements (game_id, from_player_id, to_player_id, amount)
  SELECT v_holder, (s->>'from_player_id')::UUID, (s->>'to_player_id')::UUID, (s->>'amount')::INTEGER
    FROM jsonb_array_elements(p_settlements) s;
  RETURN jsonb_build_object('success', true, 'game_id', v_holder);
EXCEPTION
  WHEN data_exception THEN
    RETURN jsonb_build_object('error', 'invalid_settlements');
END;
$$;

REVOKE ALL ON FUNCTION public.settle_evening(UUID, UUID[], JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.settle_evening(UUID, UUID[], JSONB) TO authenticated;
