-- ============================================
-- 040: whether a group shows its table (who is up, who is down) on the home.
--
-- Off by default: a group turns it on when it is created or later from its
-- settings. Only the owner decides, as with the group's name.
--
-- Purely additive. create_group_with_owner and update_group_settings are left
-- exactly as they are, because the live app calls them by their current
-- argument lists; a new parameter on either would make those calls ambiguous.
-- ============================================

ALTER TABLE public.groups
  ADD COLUMN IF NOT EXISTS show_group_table BOOLEAN NOT NULL DEFAULT FALSE;

CREATE OR REPLACE FUNCTION public.set_group_show_table(
  p_group_id UUID,
  p_show BOOLEAN
)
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

  IF p_show IS NULL THEN
    RETURN jsonb_build_object('error', 'invalid_value');
  END IF;

  SELECT owner_id INTO v_owner FROM public.groups
    WHERE id = p_group_id AND archived_at IS NULL;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'group_not_found');
  END IF;

  IF v_owner IS DISTINCT FROM uid THEN
    RETURN jsonb_build_object('error', 'owner_only');
  END IF;

  UPDATE public.groups SET show_group_table = p_show WHERE id = p_group_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.set_group_show_table(UUID, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_group_show_table(UUID, BOOLEAN) TO authenticated;
