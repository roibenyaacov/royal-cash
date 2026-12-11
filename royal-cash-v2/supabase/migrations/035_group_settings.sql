-- ============================================
-- Group settings — a default buy-in per group, and who may remove players.
--
-- 1. groups.default_buy_in: the amount every new table in this group starts
--    with. It used to be typed in on every new game. Existing groups take the
--    buy-in of their most recent game, or 50 if they never played.
--
-- 2. groups.members_can_remove_players: whether any member (not only the
--    owner) may take a player off the roster. Existing groups get TRUE —
--    everyone can remove — and a new group chooses when it is created.
--
-- Removal stays a soft-delete (is_active = false), so a removed player's
-- history, results and stats are untouched.
--
-- Idempotent: safe to re-run.
-- ============================================

ALTER TABLE public.groups
  ADD COLUMN IF NOT EXISTS default_buy_in INTEGER NOT NULL DEFAULT 50;

ALTER TABLE public.groups
  ADD COLUMN IF NOT EXISTS members_can_remove_players BOOLEAN NOT NULL DEFAULT TRUE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'groups_default_buy_in_positive'
  ) THEN
    ALTER TABLE public.groups
      ADD CONSTRAINT groups_default_buy_in_positive CHECK (default_buy_in > 0);
  END IF;
END $$;

-- Seed existing groups from their latest game.
UPDATE public.groups g
  SET default_buy_in = latest.default_buy_in
  FROM (
    SELECT DISTINCT ON (group_id) group_id, default_buy_in
    FROM public.games
    WHERE default_buy_in > 0
    ORDER BY group_id, created_at DESC
  ) AS latest
  WHERE latest.group_id = g.id
    AND g.default_buy_in = 50;

-- ============================================
-- create_group_with_owner — now with the group's settings.
-- The one-argument version from migration 020 stays for older clients.
-- ============================================
CREATE OR REPLACE FUNCTION public.create_group_with_owner(
  p_name TEXT,
  p_default_buy_in INTEGER,
  p_members_can_remove_players BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid UUID := auth.uid();
  new_id UUID := gen_random_uuid();
  trimmed TEXT;
BEGIN
  IF uid IS NULL THEN
    RETURN jsonb_build_object('error', 'not_authenticated');
  END IF;

  trimmed := trim(coalesce(p_name, ''));
  IF trimmed = '' THEN
    RETURN jsonb_build_object('error', 'empty_name');
  END IF;

  IF p_default_buy_in IS NULL OR p_default_buy_in <= 0 THEN
    RETURN jsonb_build_object('error', 'invalid_buy_in');
  END IF;

  INSERT INTO public.groups (id, name, owner_id, default_buy_in, members_can_remove_players)
    VALUES (new_id, trimmed, uid, p_default_buy_in, coalesce(p_members_can_remove_players, TRUE));

  INSERT INTO public.group_members (group_id, user_id, role)
    VALUES (new_id, uid, 'owner');

  RETURN jsonb_build_object('success', true, 'group_id', new_id);
END;
$$;

REVOKE ALL ON FUNCTION public.create_group_with_owner(TEXT, INTEGER, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_group_with_owner(TEXT, INTEGER, BOOLEAN) TO authenticated;

-- ============================================
-- update_group_settings
--
-- Any member may change the default buy-in (the group is cooperative — any
-- member can already open and run a table). Renaming the group and changing
-- who may remove players are the owner's call. NULL leaves a field as is.
-- ============================================
CREATE OR REPLACE FUNCTION public.update_group_settings(
  p_group_id UUID,
  p_name TEXT DEFAULT NULL,
  p_default_buy_in INTEGER DEFAULT NULL,
  p_members_can_remove_players BOOLEAN DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid UUID := auth.uid();
  v_owner UUID;
  trimmed TEXT;
BEGIN
  IF uid IS NULL THEN
    RETURN jsonb_build_object('error', 'not_authenticated');
  END IF;

  SELECT owner_id INTO v_owner FROM public.groups
    WHERE id = p_group_id AND archived_at IS NULL;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'group_not_found');
  END IF;

  IF NOT public.is_group_member(p_group_id) THEN
    RETURN jsonb_build_object('error', 'not_group_member');
  END IF;

  IF (p_name IS NOT NULL OR p_members_can_remove_players IS NOT NULL)
     AND v_owner IS DISTINCT FROM uid THEN
    RETURN jsonb_build_object('error', 'owner_only');
  END IF;

  IF p_default_buy_in IS NOT NULL AND p_default_buy_in <= 0 THEN
    RETURN jsonb_build_object('error', 'invalid_buy_in');
  END IF;

  IF p_name IS NOT NULL THEN
    trimmed := trim(p_name);
    IF trimmed = '' OR length(trimmed) > 80 THEN
      RETURN jsonb_build_object('error', 'invalid_name');
    END IF;
  END IF;

  UPDATE public.groups
    SET name = coalesce(trimmed, name),
        default_buy_in = coalesce(p_default_buy_in, default_buy_in),
        members_can_remove_players =
          coalesce(p_members_can_remove_players, members_can_remove_players)
    WHERE id = p_group_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.update_group_settings(UUID, TEXT, INTEGER, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_group_settings(UUID, TEXT, INTEGER, BOOLEAN) TO authenticated;

-- ============================================
-- remove_group_player — soft-delete a player from the roster.
--
-- Allowed for the owner always, and for any member when the group allows it.
-- Done in a SECURITY DEFINER function rather than by widening the
-- players_update policy, so members still cannot rename or relink players.
-- ============================================
CREATE OR REPLACE FUNCTION public.remove_group_player(p_player_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid UUID := auth.uid();
  v_group_id UUID;
  v_active BOOLEAN;
  v_owner UUID;
  v_members_can_remove BOOLEAN;
BEGIN
  IF uid IS NULL THEN
    RETURN jsonb_build_object('error', 'not_authenticated');
  END IF;

  SELECT group_id, is_active INTO v_group_id, v_active
    FROM public.players WHERE id = p_player_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'player_not_found');
  END IF;

  SELECT owner_id, members_can_remove_players INTO v_owner, v_members_can_remove
    FROM public.groups WHERE id = v_group_id;

  IF NOT public.is_group_member(v_group_id) THEN
    RETURN jsonb_build_object('error', 'not_group_member');
  END IF;

  IF v_owner IS DISTINCT FROM uid AND NOT v_members_can_remove THEN
    RETURN jsonb_build_object('error', 'not_allowed');
  END IF;

  IF v_active THEN
    UPDATE public.players
      SET is_active = FALSE, removed_at = now()
      WHERE id = p_player_id;
  END IF;

  RETURN jsonb_build_object('success', true, 'group_id', v_group_id);
END;
$$;

REVOKE ALL ON FUNCTION public.remove_group_player(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.remove_group_player(UUID) TO authenticated;

-- ============================================
-- Direct writes to players: owner only.
--
-- Migration 023 meant to do this, but the live database still carried the
-- member-wide policies from 017, so any member could rename, relink or
-- deactivate any player with a direct UPDATE — which would also make the
-- members_can_remove_players switch above meaningless. Members now remove
-- players only through remove_group_player, which honours that switch.
-- Inserting players (adding to the roster or a table) stays open to members.
-- ============================================
DROP POLICY IF EXISTS "players_update" ON public.players;
CREATE POLICY "players_update"
  ON public.players FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.groups g
      WHERE g.id = players.group_id AND g.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "players_delete" ON public.players;
CREATE POLICY "players_delete"
  ON public.players FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.groups g
      WHERE g.id = players.group_id AND g.owner_id = auth.uid()
    )
  );
