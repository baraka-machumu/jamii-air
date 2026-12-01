-- POST /admin/admins/:id/password (SUPER_ADMIN only, I.11): a super-admin sets another admin's password
-- (Node checked the rules and hashed it). Ends the admin's sessions and lifts a lock from failed
-- sign-ins, so the new password works; a disabled account stays disabled and 2FA is untouched. Not for
-- oneself (JA409 INVALID_STATE): that is fn_admin_change_password, which asks for the current one.
-- Audit-logged with the reason, never with the password.
CREATE OR REPLACE FUNCTION fn_admin_set_admin_password(
  p_admin_id          uuid,
  p_target_id         uuid,
  p_new_password_hash text,
  p_note              text)
RETURNS TABLE (admin_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN']::admin_role[]);
  PERFORM fn__require_note(p_note);
  IF p_target_id = p_admin_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;

  UPDATE admin_users a SET password_hash = p_new_password_hash, locked_at = NULL, failed_login_count = 0
  WHERE a.id = p_target_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ADMIN_NOT_FOUND';
  END IF;
  UPDATE admin_sessions s SET revoked_at = now() WHERE s.admin_id = p_target_id AND s.revoked_at IS NULL;

  PERFORM fn__admin_audit(p_admin_id, 'PASSWORD_SET', 'ADMIN', p_target_id, jsonb_build_object('note', btrim(p_note)));
  RETURN QUERY SELECT p_target_id;
END $$;
