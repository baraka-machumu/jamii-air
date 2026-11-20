-- Hourly (job orders.auto-complete; design §7.4, P-7, Q-K3): orders DELIVERED more than p_days ago
-- with no problem raised are COMPLETED and the seller told (ORDER_COMPLETED). Nothing is paid out
-- (D-23). At most p_batch per run; returns each order for order.updated.
CREATE OR REPLACE FUNCTION fn_maint_auto_complete_orders(p_days int DEFAULT 3, p_batch int DEFAULT 200)
RETURNS TABLE (order_id uuid, buyer_id uuid, seller_id uuid, notification_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_id uuid;
  o    orders%ROWTYPE;
BEGIN
  FOR v_id IN
    SELECT x.id FROM orders x
    WHERE x.status = 'DELIVERED' AND x.delivered_at < now() - make_interval(days => GREATEST(p_days, 0))
    ORDER BY x.delivered_at LIMIT GREATEST(p_batch, 1)
  LOOP
    o := fn__lock_order(v_id);
    CONTINUE WHEN o.status <> 'DELIVERED';
    UPDATE orders x SET status = 'COMPLETED', completed_at = now() WHERE x.id = o.id;
    RETURN QUERY SELECT o.id, o.buyer_id, o.seller_id,
                        fn__notify_order(o.seller_id, o.buyer_id, 'ORDER_COMPLETED', o.id),
                        fn__order_event(o.id, 'ORDER', 'COMPLETED', 'SYSTEM', NULL);
  END LOOP;
END $$;
