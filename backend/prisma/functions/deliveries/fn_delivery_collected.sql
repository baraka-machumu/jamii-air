-- POST /deliveries/:orderId/collected (design §9.2, App Flow §16.9 step 6): the assigned agent has
-- the parcel. The delivery is COLLECTED and the order SENT; the buyer is told (ORDER_SENT). Only
-- from ASSIGNED, and only while the order is PAID (a problem raised or a cancellation stops it:
-- JA409 INVALID_STATE).
CREATE OR REPLACE FUNCTION fn_delivery_collected(p_viewer_id uuid, p_order_id uuid)
RETURNS TABLE (order_id uuid, delivery_status delivery_status, order_status order_status, buyer_id uuid,
               seller_id uuid, notification_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o     orders%ROWTYPE;
  v_seq bigint;
BEGIN
  PERFORM fn__assert_delivery_agent(p_viewer_id, p_order_id, ARRAY['ASSIGNED']::delivery_status[]);
  SELECT x.* INTO o FROM orders x WHERE x.id = p_order_id;
  IF o.status <> 'PAID' THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;
  UPDATE deliveries x SET status = 'COLLECTED', collected_at = now(), updated_at = now() WHERE x.order_id = o.id;
  UPDATE orders x SET status = 'SENT', sent_at = now() WHERE x.id = o.id;
  PERFORM fn__order_event(o.id, 'DELIVERY', 'COLLECTED', CASE WHEN p_viewer_id = o.seller_id THEN 'SELLER' ELSE 'AGENT' END::order_actor, p_viewer_id);
  v_seq := fn__order_event(o.id, 'ORDER', 'SENT', CASE WHEN p_viewer_id = o.seller_id THEN 'SELLER' ELSE 'AGENT' END::order_actor, p_viewer_id);
  RETURN QUERY SELECT o.id, 'COLLECTED'::delivery_status, 'SENT'::order_status, o.buyer_id, o.seller_id,
                      fn__notify_order(o.buyer_id, COALESCE(o.seller_id, p_viewer_id), 'ORDER_SENT', o.id), v_seq;
END $$;
