-- After the gateway refused a push or the card page (Status ≠ 0, a network error; design §5.3): a
-- CREATED attempt becomes FAILED with the gateway's message, which the app shows (for example
-- "Invalid MSISDN format"). Anything else is left alone. Returns the event's seq when it moved.
CREATE OR REPLACE FUNCTION fn_record_attempt_failed(p_attempt_id uuid, p_gateway_message text, p_request_log jsonb)
RETURNS TABLE (attempt_id uuid, order_id uuid, buyer_id uuid, status payment_attempt_status, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  a     payment_attempts%ROWTYPE;
  v_seq bigint;
BEGIN
  SELECT x.* INTO a FROM payment_attempts x WHERE x.id = p_attempt_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'PAYMENT_NOT_FOUND';
  END IF;
  PERFORM fn__lock_order(a.order_id);
  SELECT x.* INTO a FROM payment_attempts x WHERE x.id = p_attempt_id FOR UPDATE;

  IF a.status = 'CREATED' THEN
    UPDATE payment_attempts x SET status = 'FAILED', settled_at = now(),
                                  gateway_message = left(btrim(p_gateway_message), 500),
                                  request_log = COALESCE(p_request_log, x.request_log)
    WHERE x.id = a.id;
    v_seq := fn__order_event(a.order_id, 'PAYMENT', 'FAILED', 'SYSTEM', NULL, left(btrim(p_gateway_message), 500),
                             jsonb_build_object('attemptId', a.id));
  END IF;
  RETURN QUERY SELECT x.id, x.order_id, x.buyer_id, x.status, v_seq FROM payment_attempts x WHERE x.id = a.id;
END $$;
