-- ============================================
-- 043: a group shows its table on the home unless its owner turns it off.
--
-- New groups start with it on, and the groups that exist are turned on once:
-- running this again changes nothing, so an owner who turned it off since
-- keeps it off.
-- ============================================

DO $$
BEGIN
  IF (SELECT column_default FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'groups' AND column_name = 'show_group_table')
     IS DISTINCT FROM 'true' THEN
    UPDATE public.groups SET show_group_table = TRUE WHERE NOT show_group_table;
    ALTER TABLE public.groups ALTER COLUMN show_group_table SET DEFAULT TRUE;
  END IF;
END;
$$;
