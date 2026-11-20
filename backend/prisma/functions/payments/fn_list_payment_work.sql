-- The payment jobs' sweep (design §7.4): besides the BullMQ job each step schedules, the worker lists
-- what is due so nothing is missed after a restart. p_kind:
--   BILLS     bills still PENDING for an order awaiting payment (bill.issue);
--   ATTEMPTS  SENT or PENDING_CONFIRMATION attempts: past expires_at (payment.timeout), and every
--             open CARD attempt (payment.card-poll; the card page has no callback);
--   ORDERS    orders AWAITING_PAYMENT past payment_due_at (order.payment-deadline).
-- Oldest first, at most p_limit (1–500).
CREATE OR REPLACE FUNCTION fn_list_payment_work(p_kind text, p_limit int DEFAULT 100)
RETURNS TABLE (kind text, id uuid, order_id uuid, channel payment_channel, gateway_ref varchar, due_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_limit int := LEAST(GREATEST(COALESCE(p_limit, 100), 1), 500);
BEGIN
  IF p_kind = 'BILLS' THEN
    RETURN QUERY
    SELECT 'BILLS', b.id, o.id, NULL::payment_channel, b.gateway_ref, b.created_at
    FROM payment_bills b JOIN orders o ON o.id = b.order_id
    WHERE b.status = 'PENDING' AND o.status = 'AWAITING_PAYMENT'
    ORDER BY b.created_at LIMIT v_limit;
  ELSIF p_kind = 'ATTEMPTS' THEN
    RETURN QUERY
    SELECT 'ATTEMPTS', a.id, a.order_id, a.channel, b.gateway_ref, a.expires_at
    FROM payment_attempts a JOIN payment_bills b ON b.id = a.bill_id
    WHERE a.status IN ('SENT', 'PENDING_CONFIRMATION') AND (a.expires_at <= now() OR a.channel = 'CARD')
    ORDER BY a.expires_at LIMIT v_limit;
  ELSIF p_kind = 'ORDERS' THEN
    RETURN QUERY
    SELECT 'ORDERS', o.id, o.id, NULL::payment_channel, b.gateway_ref, o.payment_due_at
    FROM orders o JOIN payment_bills b ON b.order_id = o.id
    WHERE o.status = 'AWAITING_PAYMENT' AND o.payment_due_at <= now()
    ORDER BY o.payment_due_at LIMIT v_limit;
  ELSE
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'VALIDATION_FAILED';
  END IF;
END $$;
