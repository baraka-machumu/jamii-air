-- POST /admin/orders/:id/problem/decide (BR-SH-13, design §10; SP-19): an admin closes a problem the
-- buyer raised — COMPLETED (no refund), or REFUNDED once the seller has refunded the buyer through
-- Lipa (Kidili holds no money, D-23). A note is required (JA422 NOTE_REQUIRED); written to
-- moderation_actions (DECIDE_ORDER_PROBLEM) and the timeline. Not PROBLEM_RAISED: JA409 INVALID_STATE.
CREATE OR REPLACE FUNCTION fn_admin_decide_order_problem(p_admin_id uuid, p_order_id uuid, p_refunded boolean, p_note text)
RETURNS TABLE (order_id uuid, order_status order_status, buyer_id uuid, seller_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o orders%ROWTYPE;
  v_to order_status := CASE WHEN p_refunded THEN 'REFUNDED' ELSE 'COMPLETED' END;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  PERFORM fn__require_note(p_note);
  o := fn__lock_order(p_order_id);
  IF o.status <> 'PROBLEM_RAISED' OR p_refunded IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;
  UPDATE orders x SET status = v_to,
                      completed_at = CASE WHEN p_refunded THEN x.completed_at ELSE now() END,
                      refunded_at = CASE WHEN p_refunded THEN now() ELSE x.refunded_at END,
                      handover_sealed = NULL,
                      flags = CASE WHEN p_refunded THEN array_remove(x.flags, 'REFUND_OWED') ELSE x.flags END
  WHERE x.id = o.id;
  INSERT INTO moderation_actions (admin_id, action, target_order_id, note)
  VALUES (p_admin_id, 'DECIDE_ORDER_PROBLEM', o.id, btrim(p_note));
  RETURN QUERY SELECT o.id, v_to, o.buyer_id, o.seller_id,
                      fn__order_event(o.id, 'ORDER', v_to::text, 'ADMIN', p_admin_id, btrim(p_note));
END $$;
