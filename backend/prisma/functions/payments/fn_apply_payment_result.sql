-- POST /payments/callback after the envelope checked out (G6), and every gateway status answer the
-- API or worker acted on (G5) (design §6.4; integration §4.6; security doc SP-04, SP-05, SP-06).
-- The API passes the parsed fields; in one transaction:
--   1. the result is recorded once per reference (payment_results, unique callback_reference); the
--      same reference again → result 'duplicate', nothing else happens;
--   2. the bill is found by our reference (KDL-…) or the gateway's; none → UNMATCHED, result
--      'payment_not_found' (the portal lists these);
--   3. the bill, its order and the attempt are locked, in that order;
--   4. the attempt: p_attempt_id when the API knows it (G5 for an attempt), else the open one, else
--      the newest EXPIRED or SUPERSEDED one; a success with none, or for one marked FAILED (a QR
--      scan, a payment made outside Kidili's prompts) gets a new QR attempt;
--   5. PENDING moves a SENT attempt to PENDING_CONFIRMATION; FAILED fails an open attempt (the buyer
--      can try again); SUCCESS whose amount is not the bill's or whose merchant is not the seller's
--      Lipa code — or a callback missing either — is HELD for an admin (SP-05), otherwise it settles
--      (fn__settle_success). A status answer (G5) carries no merchant and may carry no amount: it is
--      Kidili's own question about Kidili's bill — so it never settles an order that has a HELD
--      payment ("paid" would be that same payment, going round the admin's check).
-- Returns what the HTTP answer and the real-time events need.
CREATE OR REPLACE FUNCTION fn_apply_payment_result(
  p_source          payment_result_source,
  p_reference       text,
  p_bill_reference  text,
  p_outcome         payment_outcome,
  p_amount_tzs      bigint,
  p_merchant_code   text,
  p_transaction_ref text,
  p_result_code     text,
  p_result_message  text,
  p_source_ip       text,
  p_payload         jsonb,
  p_attempt_id      uuid,
  p_handover_hash   bytea,
  p_handover_seal   bytea)
RETURNS TABLE (
  result text, processing payment_result_processing, order_id uuid, attempt_id uuid,
  order_status order_status, attempt_status payment_attempt_status, flags order_flag[],
  buyer_id uuid, seller_id uuid, notification_ids uuid[], seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_result uuid;
  v_bill   uuid;
  b        payment_bills%ROWTYPE;
  o        orders%ROWTYPE;
  a        payment_attempts%ROWTYPE;
  v_proc   payment_result_processing := 'NO_CHANGE';
  v_reason text;
  v_notes  uuid[] := '{}';
  v_seq    bigint;
  v_held   boolean;
  v_ref    text := btrim(p_reference);
BEGIN
  IF length(v_ref) IS NULL OR length(v_ref) NOT BETWEEN 1 AND 100 OR p_outcome IS NULL OR p_source IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA422', MESSAGE = 'VALIDATION_FAILED';
  END IF;

  -- 1. Once per reference.
  INSERT INTO payment_results (source, callback_reference, bill_reference, outcome, amount_tzs, merchant_code,
                               transaction_ref, result_code, result_message, processing, source_ip, payload)
  VALUES (p_source, v_ref, left(btrim(p_bill_reference), 64), p_outcome, p_amount_tzs, left(btrim(p_merchant_code), 20),
          left(btrim(p_transaction_ref), 100), left(btrim(p_result_code), 20), left(btrim(p_result_message), 500),
          'NO_CHANGE', left(p_source_ip, 45), p_payload)
  ON CONFLICT (callback_reference) DO NOTHING
  RETURNING id INTO v_result;
  IF v_result IS NULL THEN
    RETURN QUERY
    SELECT 'duplicate', r.processing, d.id, r.attempt_id, d.status, x.status, d.flags, d.buyer_id, d.seller_id,
           '{}'::uuid[], NULL::bigint
    FROM payment_results r
    LEFT JOIN payment_bills pb ON pb.id = r.bill_id
    LEFT JOIN orders d ON d.id = pb.order_id
    LEFT JOIN payment_attempts x ON x.id = r.attempt_id
    WHERE r.callback_reference = v_ref;
    RETURN;
  END IF;

  -- 2. The bill.
  IF p_attempt_id IS NOT NULL THEN
    SELECT x.bill_id INTO v_bill FROM payment_attempts x WHERE x.id = p_attempt_id;
  ELSE
    SELECT x.id INTO v_bill FROM payment_bills x
    WHERE x.reference = btrim(p_bill_reference) OR x.gateway_ref = btrim(p_bill_reference)
    LIMIT 1;
  END IF;
  IF v_bill IS NULL THEN
    UPDATE payment_results r SET processing = 'UNMATCHED', reason = 'NO_BILL' WHERE r.id = v_result;
    RETURN QUERY SELECT 'payment_not_found', 'UNMATCHED'::payment_result_processing, NULL::uuid, NULL::uuid,
                        NULL::order_status, NULL::payment_attempt_status, NULL::order_flag[], NULL::uuid, NULL::uuid,
                        '{}'::uuid[], NULL::bigint;
    RETURN;
  END IF;

  -- 3. Locks: bill, order, attempt.
  SELECT x.* INTO b FROM payment_bills x WHERE x.id = v_bill FOR UPDATE;
  SELECT x.* INTO o FROM orders x WHERE x.id = b.order_id FOR UPDATE;

  -- 4. The attempt.
  IF p_attempt_id IS NOT NULL THEN
    SELECT x.* INTO a FROM payment_attempts x WHERE x.id = p_attempt_id FOR UPDATE;
  ELSE
    SELECT x.* INTO a FROM payment_attempts x
    WHERE x.bill_id = b.id AND x.status IN ('CREATED', 'SENT', 'PENDING_CONFIRMATION')
    ORDER BY x.created_at DESC LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN
      SELECT x.* INTO a FROM payment_attempts x
      WHERE x.bill_id = b.id AND x.status IN ('EXPIRED', 'SUPERSEDED')
      ORDER BY x.created_at DESC LIMIT 1 FOR UPDATE;
    END IF;
  END IF;
  v_held := fn__payment_held(o.id);
  -- A success with no attempt to settle, or for one already marked failed: money moved all the same.
  IF p_outcome = 'SUCCESS' AND (a.id IS NULL OR a.status = 'FAILED') AND NOT (p_source = 'STATUS_QUERY' AND v_held) THEN
    INSERT INTO payment_attempts (bill_id, order_id, buyer_id, channel, status, sent_at)
    VALUES (b.id, o.id, o.buyer_id, 'QR', 'SENT', now())
    RETURNING * INTO a;
  END IF;

  -- 5. The outcome.
  IF a.id IS NULL THEN
    v_reason := 'NO_OPEN_ATTEMPT';
  ELSIF p_outcome = 'PENDING' THEN
    IF a.status IN ('CREATED', 'SENT') THEN
      UPDATE payment_attempts x SET status = 'PENDING_CONFIRMATION', gateway_message = left(btrim(p_result_message), 500)
      WHERE x.id = a.id;
      v_seq := fn__order_event(o.id, 'PAYMENT', 'PENDING_CONFIRMATION', 'SYSTEM', NULL, NULL, jsonb_build_object('attemptId', a.id));
      v_proc := 'APPLIED';
    END IF;
  ELSIF p_outcome = 'FAILED' THEN
    IF a.status IN ('CREATED', 'SENT', 'PENDING_CONFIRMATION') THEN
      UPDATE payment_attempts x SET status = 'FAILED', settled_at = now(),
                                    gateway_message = left(btrim(p_result_message), 500)
      WHERE x.id = a.id;
      v_seq := fn__order_event(o.id, 'PAYMENT', 'FAILED', 'SYSTEM', NULL, left(btrim(p_result_message), 500),
                               jsonb_build_object('attemptId', a.id));
      v_proc := 'APPLIED';
    END IF;
  ELSIF a.status IN ('SUCCEEDED', 'HELD') THEN
    v_reason := 'ATTEMPT_' || a.status;
  ELSIF p_source = 'STATUS_QUERY' AND v_held THEN
    v_reason := 'PAYMENT_HELD';
  ELSE
    v_reason := CASE
      WHEN p_amount_tzs IS NULL AND p_source = 'CALLBACK' THEN 'AMOUNT_MISSING'
      WHEN p_amount_tzs IS NOT NULL AND p_amount_tzs <> b.amount_tzs THEN 'AMOUNT_MISMATCH'
      WHEN NULLIF(btrim(p_merchant_code), '') IS NULL AND p_source = 'CALLBACK' THEN 'MERCHANT_MISSING'
      WHEN NULLIF(btrim(p_merchant_code), '') IS NOT NULL AND btrim(p_merchant_code) <> b.merchant_code THEN 'MERCHANT_MISMATCH'
    END;
    IF v_reason IS NOT NULL THEN
      UPDATE payment_attempts x SET status = 'HELD', held_reason = v_reason, settled_at = now(),
                                    callback_reference = COALESCE(x.callback_reference, v_ref),
                                    amount_tzs = p_amount_tzs
      WHERE x.id = a.id;
      v_seq := fn__order_event(o.id, 'PAYMENT', 'HELD', 'SYSTEM', NULL, NULL,
                               jsonb_build_object('attemptId', a.id, 'reason', v_reason));
      v_proc := 'HELD';
    ELSE
      SELECT s.notification_ids, s.seq INTO v_notes, v_seq
      FROM fn__settle_success(o.id, a.id, v_ref, p_amount_tzs, 'SYSTEM', NULL, p_handover_hash, p_handover_seal) s;
      v_proc := 'APPLIED';
    END IF;
  END IF;

  UPDATE payment_results r SET bill_id = b.id, attempt_id = a.id, processing = v_proc,
                               reason = CASE WHEN v_proc = 'APPLIED' THEN NULL ELSE v_reason END
  WHERE r.id = v_result;

  RETURN QUERY
  SELECT 'processed', v_proc, d.id, a.id, d.status, x.status, d.flags, d.buyer_id, d.seller_id, v_notes, v_seq
  FROM orders d LEFT JOIN payment_attempts x ON x.id = a.id
  WHERE d.id = o.id;
END $$;
