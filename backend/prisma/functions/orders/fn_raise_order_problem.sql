-- POST /orders/:id/problem (BR-SH-13, design §10): the buyer reports a problem with a paid order before
-- it completes (PAID, READY_FOR_PICKUP, SENT or DELIVERED), in 3–1000 characters (else JA400
-- PROBLEM_INVALID). The order is PROBLEM_RAISED; the seller (ORDER_PROBLEM) and the portal see it and
-- an admin decides (fn_admin_decide_order_problem). One problem per order (JA409
-- PROBLEM_ALREADY_RAISED). Not theirs: JA404 ORDER_NOT_FOUND; another state: JA409 INVALID_STATE.
CREATE OR REPLACE FUNCTION fn_raise_order_problem(p_viewer_id uuid, p_order_id uuid, p_details text)
RETURNS TABLE (order_id uuid, order_status order_status, seller_id uuid, notification_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o         orders%ROWTYPE;
  v_details text := btrim(p_details);
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  IF length(v_details) IS NULL OR length(v_details) NOT BETWEEN 3 AND 1000 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'PROBLEM_INVALID';
  END IF;
  o := fn__lock_order(p_order_id);
  IF o.buyer_id IS DISTINCT FROM p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  ELSIF o.problem_at IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'PROBLEM_ALREADY_RAISED';
  ELSIF o.status NOT IN ('PAID', 'READY_FOR_PICKUP', 'SENT', 'DELIVERED') THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;
  UPDATE orders x SET status = 'PROBLEM_RAISED', problem_at = now(), problem_details = v_details WHERE x.id = o.id;
  RETURN QUERY SELECT o.id, 'PROBLEM_RAISED'::order_status, o.seller_id,
                      fn__notify_order(o.seller_id, p_viewer_id, 'ORDER_PROBLEM', o.id),
                      fn__order_event(o.id, 'ORDER', 'PROBLEM_RAISED', 'BUYER', p_viewer_id, v_details,
                                      jsonb_build_object('from', o.status));
END $$;
