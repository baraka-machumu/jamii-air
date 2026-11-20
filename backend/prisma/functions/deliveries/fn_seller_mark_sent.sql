-- POST /orders/:id/mark-sent (design §9.1): a seller who delivers without using the app marks a paid
-- delivery order sent. The seller becomes the delivery's agent, the delivery COLLECTED and the order
-- SENT; there is no live location, and the buyer's handover code still closes it. The buyer is told
-- (ORDER_SENT). Not this seller's: JA404 ORDER_NOT_FOUND; not PAID, a pick-up order, or the parcel
-- already with an agent: JA409 INVALID_STATE.
CREATE OR REPLACE FUNCTION fn_seller_mark_sent(p_viewer_id uuid, p_order_id uuid)
RETURNS TABLE (order_id uuid, delivery_status delivery_status, order_status order_status, buyer_id uuid,
               notification_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o     orders%ROWTYPE;
  d     deliveries%ROWTYPE;
  v_seq bigint;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_selling(p_viewer_id, false);
  o := fn__lock_order(p_order_id);
  IF o.seller_id IS DISTINCT FROM p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  END IF;
  SELECT x.* INTO d FROM deliveries x WHERE x.order_id = o.id FOR UPDATE;
  IF NOT FOUND OR o.status <> 'PAID' OR d.status NOT IN ('UNASSIGNED', 'ASSIGNED') THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;
  UPDATE deliveries x SET agent_id = p_viewer_id, status = 'COLLECTED', assigned_at = COALESCE(x.assigned_at, now()),
                          collected_at = now(), updated_at = now()
  WHERE x.order_id = o.id;
  UPDATE orders x SET status = 'SENT', sent_at = now() WHERE x.id = o.id;
  PERFORM fn__order_event(o.id, 'DELIVERY', 'COLLECTED', 'SELLER', p_viewer_id, NULL, jsonb_build_object('markedSent', true));
  v_seq := fn__order_event(o.id, 'ORDER', 'SENT', 'SELLER', p_viewer_id);
  RETURN QUERY SELECT o.id, 'COLLECTED'::delivery_status, 'SENT'::order_status, o.buyer_id,
                      fn__notify_order(o.buyer_id, p_viewer_id, 'ORDER_SENT', o.id), v_seq;
END $$;
