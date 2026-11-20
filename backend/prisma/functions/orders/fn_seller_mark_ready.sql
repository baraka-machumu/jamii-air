-- POST /orders/:id/ready (BR-SH-11, design §6.1): the seller has a paid pick-up order ready; the buyer
-- is told (ORDER_READY) and brings their handover code. Not this seller's: JA404 ORDER_NOT_FOUND; not
-- a PAID pick-up order: JA409 INVALID_STATE.
CREATE OR REPLACE FUNCTION fn_seller_mark_ready(p_viewer_id uuid, p_order_id uuid)
RETURNS TABLE (order_id uuid, order_status order_status, buyer_id uuid, notification_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o orders%ROWTYPE;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_selling(p_viewer_id, false);
  o := fn__lock_order(p_order_id);
  IF o.seller_id IS DISTINCT FROM p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  ELSIF o.fulfilment <> 'PICKUP' OR o.status <> 'PAID' THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;
  UPDATE orders x SET status = 'READY_FOR_PICKUP', ready_at = now() WHERE x.id = o.id;
  RETURN QUERY SELECT o.id, 'READY_FOR_PICKUP'::order_status, o.buyer_id,
                      fn__notify_order(o.buyer_id, p_viewer_id, 'ORDER_READY', o.id),
                      fn__order_event(o.id, 'ORDER', 'READY_FOR_PICKUP', 'SELLER', p_viewer_id);
END $$;
