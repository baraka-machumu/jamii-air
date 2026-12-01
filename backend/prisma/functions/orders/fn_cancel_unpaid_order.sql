-- POST /orders/:id/cancel (design §5.4, App Flow §16.8 step 6): the buyer cancels an order they have
-- not paid; its stock is released at once (fn__cancel_unpaid). Not theirs: JA404 ORDER_NOT_FOUND;
-- paid or already cancelled: JA409 ORDER_NOT_AWAITING_PAYMENT; a payment HELD for an admin:
-- JA409 PAYMENT_BEING_CHECKED; a PIN prompt still waiting on the phone (it could be approved after the
-- cancel): JA409 PAYMENT_IN_PROGRESS.
CREATE OR REPLACE FUNCTION fn_cancel_unpaid_order(p_viewer_id uuid, p_order_id uuid)
RETURNS TABLE (order_id uuid, status order_status, buyer_id uuid, seller_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o     orders%ROWTYPE;
  v_seq bigint;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  o := fn__lock_order(p_order_id);
  IF o.buyer_id IS DISTINCT FROM p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  ELSIF o.status <> 'AWAITING_PAYMENT' THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'ORDER_NOT_AWAITING_PAYMENT';
  END IF;
  IF fn__payment_held(o.id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'PAYMENT_BEING_CHECKED';
  ELSIF EXISTS (SELECT 1 FROM payment_attempts a
                WHERE a.order_id = o.id AND a.channel NOT IN ('CARD', 'QR')
                  AND ((a.status IN ('SENT', 'PENDING_CONFIRMATION') AND a.expires_at > now())
                       OR (a.status = 'CREATED' AND a.created_at > now() - INTERVAL '2 minutes'))) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'PAYMENT_IN_PROGRESS';
  END IF;
  v_seq := fn__cancel_unpaid(o.id, 'BUYER', p_viewer_id, 'BUYER_CANCELLED');
  RETURN QUERY SELECT o.id, 'CANCELLED'::order_status, o.buyer_id, o.seller_id, v_seq;
END $$;
