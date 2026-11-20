-- POST /deliveries/:orderId/start (design §9.2–§9.3): the assigned agent sets off with a collected
-- parcel; the delivery is ON_THE_WAY and the agent's app starts sending its location
-- (fn_add_delivery_locations). Only from COLLECTED, while the order is SENT.
CREATE OR REPLACE FUNCTION fn_delivery_start(p_viewer_id uuid, p_order_id uuid)
RETURNS TABLE (order_id uuid, delivery_status delivery_status, buyer_id uuid, seller_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o orders%ROWTYPE;
BEGIN
  PERFORM fn__assert_delivery_agent(p_viewer_id, p_order_id, ARRAY['COLLECTED']::delivery_status[]);
  SELECT x.* INTO o FROM orders x WHERE x.id = p_order_id;
  IF o.status <> 'SENT' THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;
  UPDATE deliveries x SET status = 'ON_THE_WAY', started_at = now(), updated_at = now() WHERE x.order_id = o.id;
  RETURN QUERY SELECT o.id, 'ON_THE_WAY'::delivery_status, o.buyer_id, o.seller_id,
                      fn__order_event(o.id, 'DELIVERY', 'ON_THE_WAY',
                                      CASE WHEN p_viewer_id = o.seller_id THEN 'SELLER' ELSE 'AGENT' END::order_actor, p_viewer_id);
END $$;
