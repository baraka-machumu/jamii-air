-- DELETE /me/shop/agents/:userId (BR-SH-17, design §9.1): the seller removes an agent (or withdraws an
-- invitation). Their open deliveries for this shop come back: one only assigned goes back to
-- UNASSIGNED; one already collected or on the way becomes the seller's own, so the parcel always
-- has someone answerable for it. Not an agent of this shop: JA404 AGENT_NOT_FOUND. Returns the
-- orders whose delivery changed, for delivery.updated.
CREATE OR REPLACE FUNCTION fn_remove_shop_agent(p_viewer_id uuid, p_user_id uuid)
RETURNS TABLE (order_id uuid, delivery_status delivery_status, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_order uuid;
  v_state delivery_status;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_selling(p_viewer_id, false);
  UPDATE shop_agents a SET status = 'REMOVED', answered_at = COALESCE(a.answered_at, now())
  WHERE a.seller_id = p_viewer_id AND a.user_id = p_user_id AND a.status IN ('INVITED', 'ACTIVE');
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'AGENT_NOT_FOUND';
  END IF;

  FOR v_order, v_state IN
    SELECT d.order_id, d.status FROM deliveries d JOIN orders o ON o.id = d.order_id
    WHERE o.seller_id = p_viewer_id AND d.agent_id = p_user_id
      AND d.status IN ('ASSIGNED', 'COLLECTED', 'ON_THE_WAY')
    ORDER BY d.order_id
  LOOP
    PERFORM fn__lock_order(v_order);
    UPDATE deliveries d SET agent_id = CASE WHEN v_state = 'ASSIGNED' THEN NULL ELSE p_viewer_id END,
                            status = CASE WHEN v_state = 'ASSIGNED' THEN 'UNASSIGNED' ELSE d.status END,
                            assigned_at = CASE WHEN v_state = 'ASSIGNED' THEN NULL ELSE d.assigned_at END
    WHERE d.order_id = v_order;
    RETURN QUERY
    SELECT v_order, d.status,
           fn__order_event(v_order, 'DELIVERY', CASE WHEN v_state = 'ASSIGNED' THEN 'UNASSIGNED' ELSE 'REASSIGNED' END,
                           'SELLER', p_viewer_id, NULL, jsonb_build_object('removedAgentId', p_user_id))
    FROM deliveries d WHERE d.order_id = v_order;
  END LOOP;
END $$;
