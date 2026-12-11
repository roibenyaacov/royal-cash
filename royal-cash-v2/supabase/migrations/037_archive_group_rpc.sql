-- ============================================
-- Let an owner actually archive their group.
--
-- "Delete group" sets groups.archived_at, but the SELECT policy hides
-- archived groups, and Postgres refuses an UPDATE whose new row the user
-- could no longer see. So every archive came back 403 and nothing changed.
--
-- The owner check moves into a SECURITY DEFINER function instead.
-- Idempotent: safe to re-run.
-- ============================================

CREATE OR REPLACE FUNCTION public.archive_group(p_group_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid UUID := auth.uid();
  v_owner UUID;
BEGIN
  IF uid IS NULL THEN
    RETURN jsonb_build_object('error', 'not_authenticated');
  END IF;

  SELECT owner_id INTO v_owner
    FROM public.groups
   WHERE id = p_group_id AND archived_at IS NULL;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'group_not_found');
  END IF;

  IF v_owner <> uid THEN
    RETURN jsonb_build_object('error', 'owner_only');
  END IF;

  UPDATE public.groups SET archived_at = now() WHERE id = p_group_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.archive_group(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_group(UUID) TO authenticated;
