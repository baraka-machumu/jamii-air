-- Money really moved for this attempt (design §6.3, §6.4 steps 5–6; BR-SH-09). The caller has
-- locked the bill, the order and the attempt, and checked the amount and merchant. What happens
-- depends on the order — a late success is never lost:
--   AWAITING_PAYMENT          → PAID: the stock it held is taken (stock and reserved go down);
--   CANCELLED, never paid     → PAID again if every line's stock is still free (event PAID_LATE);
--                               otherwise it stays CANCELLED with REFUND_OWED (the seller refunds);
--   already paid              → the attempt is a second payment: DOUBLE_PAID and REFUND_OWED.
-- On PAID: the bill is PAID, other open attempts SUPERSEDED, the buyer's cart lines for those options
-- deleted, a delivery row made for a delivery order, the handover code stored (only its HMAC and the
-- sealed copy the API made; BR-SH-18), and the seller (ORDER_PAID) and buyer (PAYMENT_RECEIVED) told.
-- Returns the notifications to push and the last event's seq.
CREATE OR REPLACE FUNCTION fn__settle_success(
  p_order_id       uuid,
  p_attempt_id     uuid,
  p_reference      text,
  p_amount_tzs     bigint,
  p_actor          order_actor,
  p_actor_id       uuid,
  p_handover_hash  bytea,
  p_handover_seal  bytea,
  OUT notification_ids uuid[],
  OUT seq bigint)
LANGUAGE plpgsql VOLATILE
SET search_path = public, pg_temp
AS $$
DECLARE
  o      orders%ROWTYPE;
  v_free boolean;
  v_late boolean;
BEGIN
  SELECT x.* INTO o FROM orders x WHERE x.id = p_order_id;
  notification_ids := '{}';

  UPDATE payment_attempts a SET status = 'SUCCEEDED', settled_at = now(), held_reason = NULL,
                                callback_reference = COALESCE(a.callback_reference, left(p_reference, 100)),
                                amount_tzs = COALESCE(p_amount_tzs, a.amount_tzs)
  WHERE a.id = p_attempt_id;
  UPDATE payment_bills b SET status = 'PAID', paid_at = COALESCE(b.paid_at, now()) WHERE b.order_id = o.id;
  PERFORM fn__order_event(o.id, 'PAYMENT', 'SUCCEEDED', p_actor, p_actor_id, NULL,
                          jsonb_build_object('attemptId', p_attempt_id));

  IF o.paid_at IS NULL AND o.status IN ('AWAITING_PAYMENT', 'CANCELLED') THEN
    v_late := o.status = 'CANCELLED';
    IF v_late THEN
      PERFORM 1 FROM product_options x JOIN order_items i ON i.product_option_id = x.id
      WHERE i.order_id = o.id ORDER BY x.id FOR UPDATE OF x;
      SELECT NOT EXISTS (
               SELECT 1 FROM order_items i LEFT JOIN product_options x ON x.id = i.product_option_id
               WHERE i.order_id = o.id AND (x.id IS NULL OR x.stock - x.reserved < i.quantity))
      INTO v_free;
    ELSE
      v_free := true;
    END IF;

    IF v_free THEN
      IF p_handover_hash IS NULL OR p_handover_seal IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'HANDOVER_CODE_REQUIRED';
      END IF;
      -- The stock: an unpaid order held it (reserved); a cancelled one gave it back, so only stock moves.
      UPDATE product_options x SET stock = x.stock - i.quantity,
                                   reserved = x.reserved - CASE WHEN v_late THEN 0 ELSE i.quantity END
      FROM order_items i WHERE i.order_id = o.id AND x.id = i.product_option_id;

      UPDATE orders x SET status = 'PAID', paid_at = now(), cancelled_at = NULL, cancelled_by = NULL,
                          cancel_reason = NULL, handover_hash = p_handover_hash, handover_sealed = p_handover_seal,
                          handover_tries = 0
      WHERE x.id = o.id;
      UPDATE payment_attempts a SET status = 'SUPERSEDED'
      WHERE a.order_id = o.id AND a.id <> p_attempt_id AND a.status IN ('CREATED', 'SENT', 'PENDING_CONFIRMATION');
      DELETE FROM cart_items c USING order_items i
      WHERE i.order_id = o.id AND c.user_id = o.buyer_id AND c.product_option_id = i.product_option_id;
      IF o.fulfilment = 'DELIVERY' THEN
        INSERT INTO deliveries (order_id) VALUES (o.id) ON CONFLICT DO NOTHING;
      END IF;

      seq := fn__order_event(o.id, 'ORDER', CASE WHEN v_late THEN 'PAID_LATE' ELSE 'PAID' END, p_actor, p_actor_id);
      notification_ids := array_remove(ARRAY[
        fn__notify_order(o.seller_id, o.buyer_id, 'ORDER_PAID', o.id),
        fn__notify_order(o.buyer_id, o.seller_id, 'PAYMENT_RECEIVED', o.id)], NULL);
      RETURN;
    END IF;

    -- Late, and the stock is gone: the money is the seller's to give back (D-23).
    UPDATE orders x SET flags = ARRAY(SELECT DISTINCT unnest(x.flags || 'REFUND_OWED'::order_flag) ORDER BY 1)
    WHERE x.id = o.id;
    seq := fn__order_event(o.id, 'PAYMENT', 'PAID_LATE_NO_STOCK', p_actor, p_actor_id, NULL,
                           jsonb_build_object('attemptId', p_attempt_id));
  ELSE
    -- A second payment for an order already paid.
    UPDATE orders x SET flags = ARRAY(SELECT DISTINCT unnest(x.flags || ARRAY['DOUBLE_PAID', 'REFUND_OWED']::order_flag[]) ORDER BY 1)
    WHERE x.id = o.id;
    seq := fn__order_event(o.id, 'PAYMENT', 'DOUBLE_PAID', p_actor, p_actor_id, NULL,
                           jsonb_build_object('attemptId', p_attempt_id));
  END IF;

  notification_ids := array_remove(ARRAY[
    fn__notify_order(o.seller_id, o.buyer_id, 'REFUND_OWED', o.id),
    fn__notify_order(o.buyer_id, o.seller_id, 'REFUND_OWED', o.id)], NULL);
END $$;
