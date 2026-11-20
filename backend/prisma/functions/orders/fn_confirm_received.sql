-- POST /orders/:id/received (BR-SH-11, design §6.1; P-7): the buyer confirms a delivered order; it is
-- COMPLETED and the seller told (ORDER_COMPLETED). Nothing is paid out (D-23). Not theirs: JA404
-- ORDER_NOT_FOUND; not DELIVERED: JA409 INVALID_STATE.
CREATE OR REPLACE FUNCTION fn_confirm_received(p_viewer_id uuid, p_order_id uuid)
RETURNS TABLE (order_id uuid, order_status order_status, seller_id uuid, notification_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o orders%ROWTYPE;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  o := fn__lock_order(p_order_id);
  IF o.buyer_id IS DISTINCT FROM p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  ELSIF o.status <> 'DELIVERED' THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;
  UPDATE orders x SET status = 'COMPLETED', completed_at = now() WHERE x.id = o.id;
  RETURN QUERY SELECT o.id, 'COMPLETED'::order_status, o.seller_id,
                      fn__notify_order(o.seller_id, p_viewer_id, 'ORDER_COMPLETED', o.id),
                      fn__order_event(o.id, 'ORDER', 'COMPLETED', 'BUYER', p_viewer_id);
END $$;
