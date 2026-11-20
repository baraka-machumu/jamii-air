-- After the gateway accepted a push (G2 / G3) or opened the card page (G4) (design §5.3): a CREATED
-- attempt becomes SENT and expires p_expires_seconds later (3 minutes for a push, 30 for the card
-- page; settings in the API). A callback can arrive before this is recorded: then the attempt has
-- already moved and only the provider reference and the masked log are kept. Returns the event's
-- seq when it moved, for payment.updated.
CREATE OR REPLACE FUNCTION fn_record_attempt_sent(
  p_attempt_id      uuid,
  p_provider_ref    text,
  p_gateway_message text,
  p_request_log     jsonb,
  p_expires_seconds int)
RETURNS TABLE (attempt_id uuid, order_id uuid, buyer_id uuid, status payment_attempt_status, expires_at timestamptz, seq bigint)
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

  UPDATE payment_attempts x SET provider_ref = COALESCE(left(btrim(p_provider_ref), 100), x.provider_ref),
                                gateway_message = COALESCE(left(btrim(p_gateway_message), 500), x.gateway_message),
                                request_log = COALESCE(p_request_log, x.request_log)
  WHERE x.id = a.id;
  IF a.status = 'CREATED' THEN
    UPDATE payment_attempts x SET status = 'SENT', sent_at = now(),
                                  expires_at = now() + make_interval(secs => GREATEST(p_expires_seconds, 1))
    WHERE x.id = a.id;
    v_seq := fn__order_event(a.order_id, 'PAYMENT', 'SENT', 'SYSTEM', NULL, NULL, jsonb_build_object('attemptId', a.id));
  END IF;
  RETURN QUERY SELECT x.id, x.order_id, x.buyer_id, x.status, x.expires_at, v_seq FROM payment_attempts x WHERE x.id = a.id;
END $$;
