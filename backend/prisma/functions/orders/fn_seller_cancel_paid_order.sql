-- POST /orders/:id/seller-cancel (BR-SH-11, design §10; D-23): the seller cancels a paid order they
-- cannot fulfil, with a reason the buyer reads (3–500 characters, else JA400 REASON_REQUIRED).
-- Kidili holds no money, so the order is CANCELLED with REFUND_OWED: the seller refunds the buyer
-- through Lipa and an admin records it (fn_admin_record_refund). Allowed while the parcel is still
-- the shop's: PAID, READY_FOR_PICKUP, or SENT after the agent couldn't deliver. An open delivery
-- ends FAILED; the handover code is erased. Stock is not changed — the seller corrects it in My
-- shop. The buyer is told (ORDER_CANCELLED). Not this seller's: JA404 ORDER_NOT_FOUND; otherwise
-- JA409 INVALID_STATE.
CREATE OR REPLACE FUNCTION fn_seller_cancel_paid_order(p_viewer_id uuid, p_order_id uuid, p_reason text)
RETURNS TABLE (order_id uuid, order_status order_status, flags order_flag[], buyer_id uuid, agent_id uuid,
               notification_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o        orders%ROWTYPE;
  d        deliveries%ROWTYPE;
  v_reason text := btrim(p_reason);
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  IF length(v_reason) IS NULL OR length(v_reason) NOT BETWEEN 3 AND 500 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'REASON_REQUIRED';
  END IF;
  o := fn__lock_order(p_order_id);
  IF o.seller_id IS DISTINCT FROM p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  END IF;
  SELECT x.* INTO d FROM deliveries x WHERE x.order_id = o.id FOR UPDATE;
  IF NOT (o.status IN ('PAID', 'READY_FOR_PICKUP') OR (o.status = 'SENT' AND d.status = 'FAILED')) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;

  UPDATE orders x SET status = 'CANCELLED', cancelled_at = now(), cancelled_by = 'SELLER', cancel_reason = v_reason,
                      handover_sealed = NULL,
                      flags = ARRAY(SELECT DISTINCT unnest(x.flags || 'REFUND_OWED'::order_flag) ORDER BY 1)
  WHERE x.id = o.id
  RETURNING x.flags INTO o.flags;
  UPDATE deliveries x SET status = 'FAILED', failed_at = COALESCE(x.failed_at, now()),
                          fail_reason = COALESCE(x.fail_reason, 'ORDER_CANCELLED'), updated_at = now()
  WHERE x.order_id = o.id AND x.status NOT IN ('DELIVERED', 'FAILED');

  RETURN QUERY SELECT o.id, 'CANCELLED'::order_status, o.flags, o.buyer_id, d.agent_id,
                      fn__notify_order(o.buyer_id, p_viewer_id, 'ORDER_CANCELLED', o.id),
                      fn__order_event(o.id, 'ORDER', 'CANCELLED', 'SELLER', p_viewer_id, v_reason,
                                      jsonb_build_object('refundOwedTzs', o.total_tzs));
END $$;
