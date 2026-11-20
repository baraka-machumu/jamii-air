-- POST /orders/:id/handover/unlock (BR-SH-18, design §9.4): after five wrong codes, the seller lets the
-- handover be tried again (the count starts over). Not this seller's: JA404 ORDER_NOT_FOUND; not
-- locked: JA409 INVALID_STATE.
CREATE OR REPLACE FUNCTION fn_seller_unlock_handover(p_viewer_id uuid, p_order_id uuid)
RETURNS TABLE (order_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o orders%ROWTYPE;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  o := fn__lock_order(p_order_id);
  IF o.seller_id IS DISTINCT FROM p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  ELSIF NOT 'HANDOVER_LOCKED' = ANY (o.flags) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;
  UPDATE orders x SET flags = array_remove(x.flags, 'HANDOVER_LOCKED'), handover_tries = 0 WHERE x.id = o.id;
  RETURN QUERY SELECT o.id, fn__order_event(o.id, 'DELIVERY', 'HANDOVER_UNLOCKED', 'SELLER', p_viewer_id);
END $$;
