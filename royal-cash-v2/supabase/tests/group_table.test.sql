-- The group table is on by default (migration 043), and the switch is thrown once.
\set old '\'00000000-0000-0000-0000-0000000000e8\''
DO $$ BEGIN
  IF NOT (SELECT show_group_table FROM public.groups WHERE id = '00000000-0000-0000-0000-0000000000e8')
    THEN RAISE EXCEPTION 'FAILED: an existing group is turned on'; END IF;
END $$;
UPDATE public.groups SET show_group_table = FALSE WHERE id = :old;
\i ../migrations/043_group_table_default_on.sql
DO $$ BEGIN
  IF (SELECT show_group_table FROM public.groups WHERE id = '00000000-0000-0000-0000-0000000000e8')
    THEN RAISE EXCEPTION 'FAILED: running 043 again turned it back on'; END IF;
END $$;
INSERT INTO public.groups(id, name, owner_id) VALUES ('00000000-0000-0000-0000-0000000000e9', 'New', '00000000-0000-0000-0000-0000000000e7');
DO $$ BEGIN
  IF NOT (SELECT show_group_table FROM public.groups WHERE id = '00000000-0000-0000-0000-0000000000e9')
    THEN RAISE EXCEPTION 'FAILED: a new group starts with it on'; END IF;
END $$;
DELETE FROM public.groups WHERE owner_id = '00000000-0000-0000-0000-0000000000e7';
\echo 'group table tests passed'
