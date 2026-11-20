-- For the API and the payment jobs (design §5.3, §7.4): what calling the gateway about an attempt
-- needs — the bill's references, amount and Lipa code, the channel and number, the state and the
-- clocks, the buyer. Not for the app: POST /payments/:id/check checks the buyer first. Unknown:
-- JA404 PAYMENT_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn_get_attempt_context(p_attempt_id uuid)
RETURNS TABLE (
  attempt_id uuid, order_id uuid, order_number bigint, order_status order_status, buyer_id uuid,
  channel payment_channel, msisdn varchar, status payment_attempt_status, bill_id uuid,
  bill_reference varchar, gateway_ref varchar, amount_tzs bigint, merchant_code varchar,
  created_at timestamptz, sent_at timestamptz, expires_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  IF NOT EXISTS (SELECT 1 FROM payment_attempts a WHERE a.id = p_attempt_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'PAYMENT_NOT_FOUND';
  END IF;
  RETURN QUERY
  SELECT a.id, o.id, o.number, o.status, o.buyer_id, a.channel, a.msisdn, a.status, b.id, b.reference,
         b.gateway_ref, b.amount_tzs, b.merchant_code, a.created_at, a.sent_at, a.expires_at
  FROM payment_attempts a
  JOIN orders o ON o.id = a.order_id
  JOIN payment_bills b ON b.id = a.bill_id
  WHERE a.id = p_attempt_id;
END $$;
