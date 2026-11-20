-- POST /me/agent-invites/:sellerId/accept · /decline (BR-SH-17, design §9.1): the invited person
-- becomes the shop's delivery agent, or declines. No invitation waiting: JA404 INVITE_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn_answer_agent_invite(p_viewer_id uuid, p_seller_id uuid, p_accept boolean)
RETURNS TABLE (seller_id uuid, status agent_status)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  UPDATE shop_agents a SET status = CASE WHEN p_accept THEN 'ACTIVE' ELSE 'DECLINED' END::agent_status, answered_at = now()
  WHERE a.seller_id = p_seller_id AND a.user_id = p_viewer_id AND a.status = 'INVITED';
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'INVITE_NOT_FOUND';
  END IF;
  RETURN QUERY SELECT p_seller_id, CASE WHEN p_accept THEN 'ACTIVE' ELSE 'DECLINED' END::agent_status;
END $$;
