-- ============================================
-- What a group invite is for, before signing in.
--
-- The invite page used to say only "Join a group": no group name, nobody
-- behind it, and a dead or expired link looked exactly like a live one
-- until the visitor had already signed in. This lets the page say which
-- group, who sent it, and whether the link still works, to a visitor who
-- has no account yet.
--
-- Readable by anon on purpose: the token is the secret, and it is already
-- in the visitor's hands. Only what the invite page shows is returned:
-- the group's name, the inviter's first name, and the member count.
-- ============================================

CREATE OR REPLACE FUNCTION public.get_group_invite_info(invite_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  invite RECORD;
  grp RECORD;
  inviter_name TEXT;
  members INT;
BEGIN
  SELECT * INTO invite FROM public.group_invites WHERE token = invite_token;

  IF NOT FOUND OR invite.status NOT IN ('active', 'expired') THEN
    RETURN jsonb_build_object('error', 'invalid_or_revoked_token');
  END IF;

  IF invite.status = 'expired'
     OR (invite.expires_at IS NOT NULL AND invite.expires_at < now()) THEN
    RETURN jsonb_build_object('error', 'token_expired');
  END IF;

  IF invite.max_uses IS NOT NULL AND invite.use_count >= invite.max_uses THEN
    RETURN jsonb_build_object('error', 'max_uses_reached');
  END IF;

  SELECT id, name INTO grp
    FROM public.groups
    WHERE id = invite.group_id AND archived_at IS NULL;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('error', 'invalid_or_revoked_token');
  END IF;

  SELECT NULLIF(split_part(trim(full_name), ' ', 1), '') INTO inviter_name
    FROM public.profiles
    WHERE id = invite.created_by;

  SELECT count(*) INTO members
    FROM public.group_members
    WHERE group_id = invite.group_id;

  RETURN jsonb_build_object(
    'success', true,
    'group_name', grp.name,
    'inviter_name', inviter_name,
    'member_count', members
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_group_invite_info(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_group_invite_info(TEXT) TO anon, authenticated;
