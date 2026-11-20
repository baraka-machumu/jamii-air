-- POST /orders/:id/assign (BR-SH-17, design §9.1–§9.2): the seller hands a paid delivery order to one
-- of their active agents, or to themselves (p_agent_id null or the seller). Allowed while the parcel
-- is still at the shop — UNASSIGNED or ASSIGNED (reassigning) — or after the agent couldn't deliver
-- (FAILED: try again). The agent is told (DELIVERY_ASSIGNED). Refusals: JA404 ORDER_NOT_FOUND (not
-- this seller's); JA409 INVALID_STATE (not a paid delivery order, or already collected); JA404
-- AGENT_NOT_FOUND (not an active agent of this shop).
CREATE OR REPLACE FUNCTION fn_assign_delivery(p_viewer_id uuid, p_order_id uuid, p_agent_id uuid)
RETURNS TABLE (order_id uuid, delivery_status delivery_status, agent_id uuid, buyer_id uuid, notification_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o       orders%ROWTYPE;
  d       deliveries%ROWTYPE;
  v_agent uuid := COALESCE(p_agent_id, p_viewer_id);
  v_note  uuid;
  v_seq   bigint;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_selling(p_viewer_id, false);
  o := fn__lock_order(p_order_id);
  IF o.seller_id IS DISTINCT FROM p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  END IF;
  SELECT x.* INTO d FROM deliveries x WHERE x.order_id = o.id FOR UPDATE;
  IF NOT FOUND OR o.status NOT IN ('PAID', 'SENT') OR d.status NOT IN ('UNASSIGNED', 'ASSIGNED', 'FAILED')
     OR (o.status = 'SENT' AND d.status <> 'FAILED') THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;
  IF v_agent <> p_viewer_id AND NOT EXISTS (
       SELECT 1 FROM shop_agents a JOIN users u ON u.id = a.user_id AND u.status = 'ACTIVE'
       WHERE a.seller_id = p_viewer_id AND a.user_id = v_agent AND a.status = 'ACTIVE') THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'AGENT_NOT_FOUND';
  END IF;

  UPDATE deliveries x SET agent_id = v_agent, status = 'ASSIGNED', assigned_at = now(), collected_at = NULL,
                          started_at = NULL, failed_at = NULL, fail_reason = NULL, updated_at = now()
  WHERE x.order_id = o.id;
  -- After a failed delivery the parcel is back at the shop: the order is PAID again.
  IF o.status = 'SENT' THEN
    UPDATE orders x SET status = 'PAID', sent_at = NULL WHERE x.id = o.id;
  END IF;
  v_seq := fn__order_event(o.id, 'DELIVERY', 'ASSIGNED', 'SELLER', p_viewer_id, NULL,
                           jsonb_build_object('agentId', v_agent, 'self', v_agent = p_viewer_id));
  IF v_agent <> p_viewer_id THEN
    v_note := fn__notify_order(v_agent, p_viewer_id, 'DELIVERY_ASSIGNED', o.id);
  END IF;
  RETURN QUERY SELECT o.id, 'ASSIGNED'::delivery_status, v_agent, o.buyer_id, v_note, v_seq;
END $$;
