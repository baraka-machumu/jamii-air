-- Cancels an order nobody has paid yet (design §5.4; BR-SH-09): the stock it held is released, the
-- bill is cancelled and any attempt still open is EXPIRED — a success that still arrives for it is
-- applied late (fn__settle_success), never lost. The caller has locked the order (fn__lock_order)
-- and checked it is AWAITING_PAYMENT. Returns the event's seq.
CREATE OR REPLACE FUNCTION fn__cancel_unpaid(p_order_id uuid, p_actor order_actor, p_actor_id uuid, p_reason text)
RETURNS bigint
LANGUAGE plpgsql VOLATILE
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE product_options o SET reserved = o.reserved - i.quantity
  FROM (SELECT x.product_option_id, x.quantity FROM order_items x
        WHERE x.order_id = p_order_id AND x.product_option_id IS NOT NULL
        ORDER BY x.product_option_id) i
  WHERE o.id = i.product_option_id;

  UPDATE orders x SET status = 'CANCELLED', cancelled_at = now(), cancelled_by = p_actor, cancel_reason = p_reason
  WHERE x.id = p_order_id;
  UPDATE payment_bills b SET status = 'CANCELLED' WHERE b.order_id = p_order_id AND b.status <> 'PAID';
  UPDATE payment_attempts a SET status = 'EXPIRED'
  WHERE a.order_id = p_order_id AND a.status IN ('CREATED', 'SENT', 'PENDING_CONFIRMATION');

  RETURN fn__order_event(p_order_id, 'ORDER', 'CANCELLED', p_actor, p_actor_id, NULL,
                         jsonb_build_object('reason', p_reason));
END $$;
