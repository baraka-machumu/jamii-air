-- POST /me/shop/agents (BR-SH-17, design §9.1; P-3): a seller adds a delivery agent by username. The
-- person is invited (AGENT_INVITED, an Activity row and a push) and accepts or declines. Up to
-- p_max_agents invited or active per shop (JA409 AGENTS_FULL). Refusals: JA403 NOT_A_SELLER /
-- SELLER_SUSPENDED; JA404 USER_NOT_FOUND (none, not active, a block); JA400 AGENT_IS_YOU; JA409
-- ALREADY_AGENT (invited or active already). Someone who declined or was removed can be asked again.
CREATE OR REPLACE FUNCTION fn_invite_shop_agent(p_viewer_id uuid, p_username text, p_max_agents int DEFAULT 20)
RETURNS TABLE (user_id uuid, status agent_status, notification_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_user  uuid;
  v_state agent_status;
  v_note  uuid;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_selling(p_viewer_id, true);
  PERFORM 1 FROM sellers s WHERE s.user_id = p_viewer_id FOR UPDATE;

  SELECT u.id INTO v_user FROM users u
  WHERE u.username = btrim(p_username)::citext AND u.status = 'ACTIVE'
    AND NOT fn__is_blocked_either_way(p_viewer_id, u.id);
  IF v_user IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'USER_NOT_FOUND';
  ELSIF v_user = p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'AGENT_IS_YOU';
  END IF;

  SELECT a.status INTO v_state FROM shop_agents a WHERE a.seller_id = p_viewer_id AND a.user_id = v_user;
  IF v_state IN ('INVITED', 'ACTIVE') THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'ALREADY_AGENT';
  END IF;
  IF (SELECT count(*) FROM shop_agents a WHERE a.seller_id = p_viewer_id AND a.status IN ('INVITED', 'ACTIVE')) >= p_max_agents THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'AGENTS_FULL';
  END IF;

  INSERT INTO shop_agents AS a (seller_id, user_id) VALUES (p_viewer_id, v_user)
  ON CONFLICT (seller_id, user_id) DO UPDATE SET status = 'INVITED', invited_at = now(), answered_at = NULL;
  v_note := fn__notify_order(v_user, p_viewer_id, 'AGENT_INVITED', NULL);

  RETURN QUERY SELECT v_user, 'INVITED'::agent_status, v_note;
END $$;
