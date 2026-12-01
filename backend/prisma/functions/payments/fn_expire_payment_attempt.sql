-- Worker job payment.timeout (design §5.4, §7.4): once the worker found nothing paid (G5 when the
-- gateway allows it), a SENT or PENDING_CONFIRMATION attempt past expires_at becomes EXPIRED and the
-- app offers Send again. A CREATED attempt over 2 minutes old is one whose API process stopped before the
-- gateway's answer was recorded: it expires the same way. A late success still settles it (fn__settle_success). Anything else changes
-- nothing (changed = false), so the job is safe to run twice.
CREATE OR REPLACE FUNCTION fn_expire_payment_attempt(p_attempt_id uuid)
RETURNS TABLE (attempt_id uuid, order_id uuid, buyer_id uuid, status payment_attempt_status, changed boolean, seq bigint)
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

  IF (a.status IN ('SENT', 'PENDING_CONFIRMATION') AND a.expires_at <= now())
     OR (a.status = 'CREATED' AND a.created_at <= now() - INTERVAL '2 minutes') THEN
    UPDATE payment_attempts x SET status = 'EXPIRED' WHERE x.id = a.id;
    v_seq := fn__order_event(a.order_id, 'PAYMENT', 'EXPIRED', 'SYSTEM', NULL, NULL, jsonb_build_object('attemptId', a.id));
  END IF;
  RETURN QUERY SELECT x.id, x.order_id, x.buyer_id, x.status, v_seq IS NOT NULL, v_seq
               FROM payment_attempts x WHERE x.id = a.id;
END $$;
