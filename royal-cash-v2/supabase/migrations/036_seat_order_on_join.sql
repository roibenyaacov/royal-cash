-- ============================================
-- New seats go to the end of the table, in the database too.
--
-- A player seated at a table got seat_order NULL, which the roster query
-- sorts alphabetically. The screen, meanwhile, shows them in the order they
-- were added. So a few seconds after seating people, the next realtime
-- refresh reshuffled the table by name — and a seat being dragged at that
-- moment could land somewhere other than where it was dropped.
--
-- Now a new seat is numbered after the last one, so the stored order is the
-- order on screen. Games that still have unnumbered seats (tables from before
-- this, never rearranged) are left alone: numbering only the newcomer would
-- put them ahead of everyone else.
--
-- Idempotent: safe to re-run.
-- ============================================

CREATE OR REPLACE FUNCTION public.assign_seat_order_on_join()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.seat_order IS NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.game_players
        WHERE game_id = NEW.game_id AND seat_order IS NULL
     )
  THEN
    SELECT coalesce(max(seat_order), -1) + 1 INTO NEW.seat_order
      FROM public.game_players
     WHERE game_id = NEW.game_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS game_players_assign_seat_order ON public.game_players;
CREATE TRIGGER game_players_assign_seat_order
  BEFORE INSERT ON public.game_players
  FOR EACH ROW EXECUTE FUNCTION public.assign_seat_order_on_join();
