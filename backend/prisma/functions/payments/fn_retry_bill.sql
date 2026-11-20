-- POST /orders/:id/bill/retry (design §5.2): the buyer asks again for a bill that FAILED; it goes
-- back to PENDING and the API calls G1 (bill_id returned). A bill still PENDING or already ISSUED
-- is returned as it is. Not theirs: JA404 ORDER_NOT_FOUND; not awaiting payment: JA409
-- ORDER_NOT_AWAITING_PAYMENT.
CREATE OR REPLACE FUNCTION fn_retry_bill(p_viewer_id uuid, p_order_id uuid)
RETURNS TABLE (bill_id uuid, bill_status bill_status)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o orders%ROWTYPE;
  b payment_bills%ROWTYPE;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  o := fn__lock_order(p_order_id);
  IF o.buyer_id IS DISTINCT FROM p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  ELSIF o.status <> 'AWAITING_PAYMENT' OR o.payment_due_at <= now() THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'ORDER_NOT_AWAITING_PAYMENT';
  END IF;
  UPDATE payment_bills x SET status = 'PENDING' WHERE x.order_id = o.id AND x.status = 'FAILED';
  SELECT x.* INTO b FROM payment_bills x WHERE x.order_id = o.id;
  RETURN QUERY SELECT b.id, b.status;
END $$;
