-- POST /deliveries/:orderId/failed (design §9.2): the assigned agent couldn't deliver (the buyer not
-- there, a wrong address…) and says why (3–300 characters, else JA400 REASON_REQUIRED). The delivery
-- is FAILED and location sharing stops; the order stays SENT until the seller assigns it again
-- (fn_assign_delivery) or cancels it (fn_seller_cancel_paid_order). The seller is told
-- (DELIVERY_FAILED). From ASSIGNED, COLLECTED or ON_THE_WAY.
CREATE OR REPLACE FUNCTION fn_delivery_failed(p_viewer_id uuid, p_order_id uuid, p_reason text)
RETURNS TABLE (order_id uuid, delivery_status delivery_status, buyer_id uuid, seller_id uuid, notification_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o        orders%ROWTYPE;
  v_reason text := btrim(p_reason);
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  IF length(v_reason) IS NULL OR length(v_reason) NOT BETWEEN 3 AND 300 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'REASON_REQUIRED';
  END IF;
  PERFORM fn__assert_delivery_agent(p_viewer_id, p_order_id, ARRAY['ASSIGNED', 'COLLECTED', 'ON_THE_WAY']::delivery_status[]);
  SELECT x.* INTO o FROM orders x WHERE x.id = p_order_id;
  UPDATE deliveries x SET status = 'FAILED', failed_at = now(), fail_reason = v_reason, updated_at = now()
  WHERE x.order_id = o.id;
  RETURN QUERY
  SELECT o.id, 'FAILED'::delivery_status, o.buyer_id, o.seller_id,
         CASE WHEN p_viewer_id <> o.seller_id THEN fn__notify_order(o.seller_id, p_viewer_id, 'DELIVERY_FAILED', o.id) END,
         fn__order_event(o.id, 'DELIVERY', 'FAILED',
                         CASE WHEN p_viewer_id = o.seller_id THEN 'SELLER' ELSE 'AGENT' END::order_actor, p_viewer_id, v_reason);
END $$;
