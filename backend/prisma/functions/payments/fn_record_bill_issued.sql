-- After G1 answered with Status 0 and a reference (design §5.2; integration §4.1): the bill keeps the
-- gateway's own reference and QR and becomes ISSUED, so payments can start. When the order was
-- cancelled or paid meanwhile, the reference and QR are still kept (a late payment can name them)
-- and the state is left alone. request_log is the masked request and answer (SP-11). Returns the
-- event's seq when the bill became ISSUED, for order.updated.
CREATE OR REPLACE FUNCTION fn_record_bill_issued(
  p_bill_id     uuid,
  p_gateway_ref text,
  p_qr_payload  text,
  p_request_log jsonb)
RETURNS TABLE (order_id uuid, bill_status bill_status, order_status order_status, buyer_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  b     payment_bills%ROWTYPE;
  o     orders%ROWTYPE;
  v_seq bigint;
BEGIN
  IF length(btrim(COALESCE(p_gateway_ref, ''))) NOT BETWEEN 1 AND 64 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'BILL_INVALID';
  END IF;
  SELECT x.* INTO b FROM payment_bills x WHERE x.id = p_bill_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'BILL_NOT_FOUND';
  END IF;
  SELECT x.* INTO o FROM orders x WHERE x.id = b.order_id FOR UPDATE;

  UPDATE payment_bills x SET gateway_ref = btrim(p_gateway_ref), qr_payload = NULLIF(btrim(p_qr_payload), ''),
                             request_log = p_request_log, last_error = NULL,
                             issued_at = COALESCE(x.issued_at, now()),
                             status = CASE WHEN x.status IN ('PENDING', 'FAILED') AND o.status = 'AWAITING_PAYMENT'
                                           THEN 'ISSUED' ELSE x.status END
  WHERE x.id = b.id
  RETURNING x.status INTO b.status;

  IF b.status = 'ISSUED' THEN
    v_seq := fn__order_event(o.id, 'PAYMENT', 'BILL_ISSUED', 'SYSTEM', NULL);
  END IF;
  RETURN QUERY SELECT o.id, b.status, o.status, o.buyer_id, v_seq;
END $$;
