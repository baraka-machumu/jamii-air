-- POST /orders/:id/payments (BR-SH-08, design §5.3, §5.5; security doc SP-07): the buyer starts paying
-- an order by a push prompt (MPESA, MIXX, AIRTEL, HALOPESA, AZAMPESA, TPESA, JAMII_WALLET; msisdn
-- 255XXXXXXXXX, else JA400 MSISDN_INVALID), the card page (CARD) or the QR (QR). The attempt is
-- written before the gateway is called; the API then calls it with what is returned and records
-- the answer (fn_record_attempt_sent / _failed). Refusals:
--   JA404 ORDER_NOT_FOUND (not theirs); JA409 ALREADY_PAID; JA409 ORDER_NOT_AWAITING_PAYMENT
--   (cancelled, or past its deadline); JA409 PAYMENT_NOT_READY (the bill is not ISSUED);
--   JA409 PAYMENT_BEING_CHECKED — money already moved for this order and Kidili is checking it (HELD):
--   paying again could charge the buyer twice;
--   JA409 PAYMENT_IN_PROGRESS — one live push or card attempt at a time: one younger than
--   p_wait_seconds makes the new one wait (DETAIL: the seconds left); an older one is SUPERSEDED,
--   and a success that still arrives for it settles the order (fn__settle_success);
--   JA429 TOO_MANY_PAYMENT_REQUESTS — at most p_max_pushes push attempts per order. The limits per
--   phone number and per buyer are Redis counters in the API (SP-07).
-- QR needs no gateway call: its attempt is SENT at once, expires with the order, and a newer push or
-- card attempt supersedes it; asking for QR again returns the open one. Idempotency-Key: a repeat
-- returns the first attempt (replayed = true).
CREATE OR REPLACE FUNCTION fn_start_payment_attempt(
  p_viewer_id       uuid,
  p_order_id        uuid,
  p_channel         payment_channel,
  p_msisdn          text,
  p_idempotency_key text,
  p_request_hash    text,
  p_max_pushes      int DEFAULT 5,
  p_wait_seconds    int DEFAULT 15)
RETURNS TABLE (
  attempt_id uuid, status payment_attempt_status, channel payment_channel, msisdn varchar,
  replayed boolean, order_number bigint, bill_reference varchar, gateway_ref varchar,
  amount_tzs bigint, merchant_code varchar, qr_payload text, expires_at timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c_route  constant text := 'POST /orders/:id/payments';
  v_replay jsonb;
  o        orders%ROWTYPE;
  b        payment_bills%ROWTYPE;
  v_live   payment_attempts%ROWTYPE;
  v_push   boolean := p_channel NOT IN ('CARD', 'QR');
  v_msisdn text := CASE WHEN p_channel NOT IN ('CARD', 'QR') THEN p_msisdn END;
  v_id     uuid;
  v_left   int;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  IF p_channel IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'PAYMENT_CHANNEL_INVALID';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    v_replay := fn__claim_idempotency_key(p_viewer_id, p_idempotency_key, c_route, p_request_hash);
    IF v_replay IS NOT NULL THEN
      RETURN QUERY
      SELECT a.id, a.status, a.channel, a.msisdn, true, d.number, x.reference, x.gateway_ref, x.amount_tzs,
             x.merchant_code, x.qr_payload, a.expires_at
      FROM payment_attempts a JOIN payment_bills x ON x.id = a.bill_id JOIN orders d ON d.id = a.order_id
      WHERE a.id = (v_replay->>'attemptId')::uuid;
      RETURN;
    END IF;
  END IF;

  o := fn__lock_order(p_order_id);
  IF o.buyer_id IS DISTINCT FROM p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  ELSIF o.paid_at IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'ALREADY_PAID';
  ELSIF o.status <> 'AWAITING_PAYMENT' OR o.payment_due_at <= now() THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'ORDER_NOT_AWAITING_PAYMENT';
  END IF;
  IF fn__payment_held(o.id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'PAYMENT_BEING_CHECKED';
  END IF;
  SELECT x.* INTO b FROM payment_bills x WHERE x.order_id = o.id;
  IF b.status <> 'ISSUED' OR (p_channel = 'QR' AND b.qr_payload IS NULL) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'PAYMENT_NOT_READY';
  END IF;
  IF v_push AND (v_msisdn IS NULL OR v_msisdn !~ '^255[0-9]{9}$') THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'MSISDN_INVALID';
  END IF;

  IF p_channel = 'QR' THEN
    SELECT a.* INTO v_live FROM payment_attempts a
    WHERE a.order_id = o.id AND a.channel = 'QR' AND a.status = 'SENT'
    ORDER BY a.created_at DESC LIMIT 1 FOR UPDATE;
    IF FOUND THEN
      v_id := v_live.id;
    END IF;
  ELSE
    SELECT a.* INTO v_live FROM payment_attempts a
    WHERE a.order_id = o.id AND a.channel <> 'QR' AND a.status IN ('CREATED', 'SENT', 'PENDING_CONFIRMATION')
    ORDER BY a.created_at DESC LIMIT 1 FOR UPDATE;
    IF FOUND THEN
      v_left := CEIL(EXTRACT(EPOCH FROM v_live.created_at + make_interval(secs => p_wait_seconds) - now()))::int;
      IF v_left > 0 THEN
        RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'PAYMENT_IN_PROGRESS', DETAIL = v_left::text;
      END IF;
    END IF;
    IF v_push AND (SELECT count(*) FROM payment_attempts a
                   WHERE a.order_id = o.id AND a.channel NOT IN ('CARD', 'QR')) >= p_max_pushes THEN
      RAISE EXCEPTION USING ERRCODE = 'JA429', MESSAGE = 'TOO_MANY_PAYMENT_REQUESTS';
    END IF;
    UPDATE payment_attempts a SET status = 'SUPERSEDED'
    WHERE a.order_id = o.id AND a.status IN ('CREATED', 'SENT', 'PENDING_CONFIRMATION');
  END IF;

  IF v_id IS NULL THEN
    INSERT INTO payment_attempts (bill_id, order_id, buyer_id, channel, msisdn, status, sent_at, expires_at)
    VALUES (b.id, o.id, p_viewer_id, p_channel, v_msisdn,
            CASE WHEN p_channel = 'QR' THEN 'SENT' ELSE 'CREATED' END::payment_attempt_status,
            CASE WHEN p_channel = 'QR' THEN now() END,
            CASE WHEN p_channel = 'QR' THEN o.payment_due_at END)
    RETURNING id INTO v_id;
    PERFORM fn__order_event(o.id, 'PAYMENT', CASE WHEN p_channel = 'QR' THEN 'SENT' ELSE 'CREATED' END,
                            'BUYER', p_viewer_id, NULL,
                            jsonb_build_object('attemptId', v_id, 'channel', p_channel));
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    UPDATE idempotency_keys k SET response_body = jsonb_build_object('attemptId', v_id)
    WHERE k.user_id = p_viewer_id AND k.key = p_idempotency_key;
  END IF;

  RETURN QUERY
  SELECT a.id, a.status, a.channel, a.msisdn, false, o.number, b.reference, b.gateway_ref, b.amount_tzs,
         b.merchant_code, b.qr_payload, a.expires_at
  FROM payment_attempts a WHERE a.id = v_id;
END $$;
