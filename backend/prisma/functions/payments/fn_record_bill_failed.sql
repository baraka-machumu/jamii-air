-- After G1 failed (design §5.2): counts the try and keeps the gateway's message. With p_give_up (the
-- bill.issue job's retries ran out, or the deadline is near) a PENDING bill becomes FAILED and the
-- buyer is told (order.updated); the buyer can ask again (fn_retry_bill). Only a PENDING bill
-- changes.
CREATE OR REPLACE FUNCTION fn_record_bill_failed(
  p_bill_id     uuid,
  p_error       text,
  p_give_up     boolean,
  p_request_log jsonb)
RETURNS TABLE (order_id uuid, bill_status bill_status, tries int, buyer_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  b     payment_bills%ROWTYPE;
  o     orders%ROWTYPE;
  v_seq bigint;
BEGIN
  SELECT x.* INTO b FROM payment_bills x WHERE x.id = p_bill_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'BILL_NOT_FOUND';
  END IF;
  SELECT x.* INTO o FROM orders x WHERE x.id = b.order_id FOR UPDATE;

  IF b.status = 'PENDING' THEN
    UPDATE payment_bills x SET tries = x.tries + 1, last_error = left(btrim(p_error), 500), request_log = p_request_log,
                               status = CASE WHEN p_give_up THEN 'FAILED' ELSE 'PENDING' END::bill_status
    WHERE x.id = b.id
    RETURNING x.status, x.tries INTO b.status, b.tries;
    IF b.status = 'FAILED' THEN
      v_seq := fn__order_event(o.id, 'PAYMENT', 'BILL_FAILED', 'SYSTEM', NULL);
    END IF;
  END IF;
  RETURN QUERY SELECT o.id, b.status, b.tries, o.buyer_id, v_seq;
END $$;
