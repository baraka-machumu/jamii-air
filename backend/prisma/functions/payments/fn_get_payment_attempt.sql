-- GET /payments/:id (design §5.3, §7.3; the pay screen polls it every 5 s): the buyer's own attempt,
-- its state and the gateway's message, with the order's state. Anyone else: JA404 PAYMENT_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn_get_payment_attempt(p_viewer_id uuid, p_attempt_id uuid)
RETURNS TABLE (
  attempt_id uuid, order_id uuid, order_number bigint, order_status order_status, channel payment_channel,
  status payment_attempt_status, msisdn varchar, amount_tzs bigint, gateway_message varchar, qr_payload text,
  created_at timestamptz, sent_at timestamptz, expires_at timestamptz, settled_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  IF NOT EXISTS (SELECT 1 FROM payment_attempts a JOIN orders o ON o.id = a.order_id
                 WHERE a.id = p_attempt_id AND o.buyer_id = p_viewer_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'PAYMENT_NOT_FOUND';
  END IF;
  RETURN QUERY
  SELECT a.id, o.id, o.number, o.status, a.channel, a.status, a.msisdn, b.amount_tzs, a.gateway_message,
         CASE WHEN a.channel = 'QR' THEN b.qr_payload END,
         a.created_at, a.sent_at, a.expires_at, a.settled_at
  FROM payment_attempts a
  JOIN orders o ON o.id = a.order_id
  JOIN payment_bills b ON b.id = a.bill_id
  WHERE a.id = p_attempt_id;
END $$;
