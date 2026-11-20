-- POST /admin/orders/:id/refund-recorded (BR-SH-14, design §10; D-23; SP-19): an admin records that
-- the seller refunded what was owed (a paid order they cancelled, a late payment with no stock, a
-- second payment). REFUND_OWED is cleared; a cancelled order becomes REFUNDED, any other keeps its
-- state (DOUBLE_PAID stays as history). A note is required (JA422 NOTE_REQUIRED); written to
-- moderation_actions (RECORD_REFUND) and the timeline. Nothing owed: JA409 INVALID_STATE.
CREATE OR REPLACE FUNCTION fn_admin_record_refund(p_admin_id uuid, p_order_id uuid, p_note text)
RETURNS TABLE (order_id uuid, order_status order_status, flags order_flag[], buyer_id uuid, seller_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o orders%ROWTYPE;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  PERFORM fn__require_note(p_note);
  o := fn__lock_order(p_order_id);
  IF NOT 'REFUND_OWED' = ANY (o.flags) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;
  UPDATE orders x SET flags = array_remove(x.flags, 'REFUND_OWED'), refunded_at = now(),
                      status = CASE WHEN x.status = 'CANCELLED' THEN 'REFUNDED' ELSE x.status END
  WHERE x.id = o.id
  RETURNING x.status, x.flags INTO o.status, o.flags;
  INSERT INTO moderation_actions (admin_id, action, target_order_id, note)
  VALUES (p_admin_id, 'RECORD_REFUND', o.id, btrim(p_note));
  RETURN QUERY SELECT o.id, o.status, o.flags, o.buyer_id, o.seller_id,
                      fn__order_event(o.id, 'ORDER', 'REFUND_RECORDED', 'ADMIN', p_admin_id, btrim(p_note));
END $$;
