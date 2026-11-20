-- POST /admin/payments/:id/resolve (BR-SH-14, design §6.3 HELD; security doc SP-05, SP-19): an admin
-- who compared a HELD payment with the gateway's record decides it. Succeeded → it settles like any
-- success (fn__settle_success: paid, paid late, or a refund owed); failed → FAILED. A note is required
-- (JA422 NOTE_REQUIRED); written to moderation_actions (RESOLVE_PAYMENT) and the order's timeline.
-- Not HELD: JA409 INVALID_STATE; unknown: JA404 PAYMENT_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn_admin_resolve_payment(
  p_admin_id      uuid,
  p_attempt_id    uuid,
  p_succeeded     boolean,
  p_note          text,
  p_handover_hash bytea,
  p_handover_seal bytea)
RETURNS TABLE (attempt_id uuid, status payment_attempt_status, order_id uuid, order_status order_status,
               flags order_flag[], buyer_id uuid, seller_id uuid, notification_ids uuid[], seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  a       payment_attempts%ROWTYPE;
  v_notes uuid[] := '{}';
  v_seq   bigint;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  PERFORM fn__require_note(p_note);
  SELECT x.* INTO a FROM payment_attempts x WHERE x.id = p_attempt_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'PAYMENT_NOT_FOUND';
  END IF;
  PERFORM fn__lock_order(a.order_id);
  SELECT x.* INTO a FROM payment_attempts x WHERE x.id = p_attempt_id FOR UPDATE;
  IF a.status <> 'HELD' OR p_succeeded IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;

  IF p_succeeded THEN
    SELECT s.notification_ids, s.seq INTO v_notes, v_seq
    FROM fn__settle_success(a.order_id, a.id, a.callback_reference, a.amount_tzs, 'ADMIN', p_admin_id,
                            p_handover_hash, p_handover_seal) s;
  ELSE
    UPDATE payment_attempts x SET status = 'FAILED', settled_at = now() WHERE x.id = a.id;
    v_seq := fn__order_event(a.order_id, 'PAYMENT', 'FAILED', 'ADMIN', p_admin_id, btrim(p_note),
                             jsonb_build_object('attemptId', a.id));
  END IF;
  INSERT INTO moderation_actions (admin_id, action, target_order_id, note)
  VALUES (p_admin_id, 'RESOLVE_PAYMENT', a.order_id, btrim(p_note));

  RETURN QUERY
  SELECT x.id, x.status, o.id, o.status, o.flags, o.buyer_id, o.seller_id, v_notes, v_seq
  FROM payment_attempts x JOIN orders o ON o.id = x.order_id WHERE x.id = a.id;
END $$;
