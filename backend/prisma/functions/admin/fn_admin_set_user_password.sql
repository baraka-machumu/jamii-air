-- POST /admin/users/:id/password (SUPER_ADMIN only, I.11): a super-admin sets an app user's password
-- (Node checked the rules and hashed it). Every session and push token of the user is removed and an
-- unused reset code is spent, so only the new password lets anyone in. The account's status does not
-- change: a suspended user stays suspended. Logged in moderation_actions, never with the password.
CREATE OR REPLACE FUNCTION fn_admin_set_user_password(
  p_admin_id          uuid,
  p_user_id           uuid,
  p_new_password_hash text,
  p_note              text)
RETURNS TABLE (revoked_sessions int)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_rows int;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN']::admin_role[]);
  PERFORM fn__require_note(p_note);

  UPDATE users u SET password_hash = p_new_password_hash, password_changed_at = now() WHERE u.id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'USER_NOT_FOUND';
  END IF;

  UPDATE password_reset_codes r SET used_at = now() WHERE r.user_id = p_user_id AND r.used_at IS NULL;
  SELECT count(DISTINCT t.family_id)::int INTO v_rows
  FROM refresh_tokens t WHERE t.user_id = p_user_id AND t.revoked_at IS NULL;
  UPDATE refresh_tokens t SET revoked_at = now() WHERE t.user_id = p_user_id AND t.revoked_at IS NULL;
  DELETE FROM device_push_tokens d WHERE d.user_id = p_user_id;

  INSERT INTO moderation_actions (admin_id, action, target_user_id, note)
  VALUES (p_admin_id, 'SET_USER_PASSWORD', p_user_id, btrim(p_note));

  RETURN QUERY SELECT v_rows;
END $$;
