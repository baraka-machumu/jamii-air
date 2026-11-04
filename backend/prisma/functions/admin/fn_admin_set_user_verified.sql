-- POST /admin/users/:id/verify · /unverify (BR-UD-11, Q-K6): only an admin gives or removes an
-- account's verified mark (User detail). Idempotent. Logged in moderation_actions.
CREATE OR REPLACE FUNCTION fn_admin_set_user_verified(p_admin_id uuid, p_user_id uuid, p_verified boolean, p_note text)
RETURNS TABLE (user_id uuid, is_verified boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  PERFORM fn__require_note(p_note);

  UPDATE users u SET is_verified = p_verified WHERE u.id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'USER_NOT_FOUND';
  END IF;

  INSERT INTO moderation_actions (admin_id, action, target_user_id, note)
  VALUES (p_admin_id, CASE WHEN p_verified THEN 'VERIFY_USER' ELSE 'UNVERIFY_USER' END::moderation_action_type,
          p_user_id, btrim(p_note));

  RETURN QUERY SELECT p_user_id, p_verified;
END $$;
