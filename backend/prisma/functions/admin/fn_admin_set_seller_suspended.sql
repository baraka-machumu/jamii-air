-- POST /admin/sellers/:userId/suspend · /reinstate (BR-SH-03, D-17; Kidili K6a): an admin stops a
-- seller from selling — their products are hidden; open orders continue — or lets them sell again.
-- The note is the reason the seller sees on My shop. Not a seller: JA404 SELLER_NOT_FOUND; already in
-- that state: JA409 INVALID_STATE. Logged in moderation_actions.
CREATE OR REPLACE FUNCTION fn_admin_set_seller_suspended(p_admin_id uuid, p_user_id uuid, p_suspended boolean, p_note text)
RETURNS TABLE (user_id uuid, suspended boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  s sellers%ROWTYPE;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  PERFORM fn__require_note(p_note);

  SELECT * INTO s FROM sellers x WHERE x.user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'SELLER_NOT_FOUND';
  ELSIF (s.suspended_at IS NOT NULL) = p_suspended THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;

  UPDATE sellers x SET suspended_at = CASE WHEN p_suspended THEN now() END,
                       suspended_reason = CASE WHEN p_suspended THEN btrim(p_note) END
  WHERE x.user_id = p_user_id;
  INSERT INTO moderation_actions (admin_id, action, target_user_id, note)
  VALUES (p_admin_id, CASE WHEN p_suspended THEN 'SUSPEND_SELLER' ELSE 'REINSTATE_SELLER' END::moderation_action_type,
          p_user_id, btrim(p_note));

  RETURN QUERY SELECT p_user_id, p_suspended;
END $$;
