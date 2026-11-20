-- POST /deliveries/:orderId/handover (BR-SH-18, design §9.4; security doc SP-16): the buyer's 4-digit
-- code marks the order delivered. The API sends the code's HMAC (keyed with its own secret), never
-- the code. Who may try:
--   a delivery order — the assigned agent (or the seller delivering it), once the parcel is
--   COLLECTED or ON_THE_WAY and the order SENT;
--   a pick-up order — the seller, once it is PAID or READY_FOR_PICKUP.
-- Right → DELIVERED: the order and delivery are DELIVERED, the sealed copy of the code is erased,
-- location sharing stops, and the buyer (and the seller, when an agent delivered) are told.
-- Wrong → the try is counted and result WRONG_CODE with tries_left; the p_max_tries-th wrong code
-- locks the handover (HANDOVER_LOCKED flag, the seller told) until the seller or an admin unlocks it.
-- A wrong code is an answer, not an error, so the count is kept. Locked already: result LOCKED.
-- Not theirs: JA404 ORDER_NOT_FOUND; the wrong state: JA409 INVALID_STATE.
CREATE OR REPLACE FUNCTION fn_delivery_handover(p_viewer_id uuid, p_order_id uuid, p_code_hash bytea, p_max_tries int DEFAULT 5)
RETURNS TABLE (result text, tries_left int, order_id uuid, order_status order_status, buyer_id uuid,
               seller_id uuid, notification_ids uuid[], seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o       orders%ROWTYPE;
  d       deliveries%ROWTYPE;
  v_actor order_actor;
  v_seq   bigint;
  v_notes uuid[];
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  o := fn__lock_order(p_order_id);
  SELECT x.* INTO d FROM deliveries x WHERE x.order_id = o.id FOR UPDATE;

  IF o.fulfilment = 'PICKUP' THEN
    IF o.seller_id IS DISTINCT FROM p_viewer_id THEN
      RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
    ELSIF o.status NOT IN ('PAID', 'READY_FOR_PICKUP') THEN
      RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
    END IF;
    v_actor := 'SELLER';
  ELSE
    IF d.agent_id IS DISTINCT FROM p_viewer_id THEN
      RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
    ELSIF o.status <> 'SENT' OR d.status NOT IN ('COLLECTED', 'ON_THE_WAY') THEN
      RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
    END IF;
    v_actor := CASE WHEN p_viewer_id = o.seller_id THEN 'SELLER' ELSE 'AGENT' END;
  END IF;

  IF 'HANDOVER_LOCKED' = ANY (o.flags) THEN
    RETURN QUERY SELECT 'LOCKED', 0, o.id, o.status, o.buyer_id, o.seller_id, '{}'::uuid[], NULL::bigint;
    RETURN;
  END IF;

  IF p_code_hash IS NULL OR o.handover_hash IS NULL OR p_code_hash <> o.handover_hash THEN
    UPDATE orders x SET handover_tries = x.handover_tries + 1,
                        flags = CASE WHEN x.handover_tries + 1 >= p_max_tries
                                     THEN ARRAY(SELECT DISTINCT unnest(x.flags || 'HANDOVER_LOCKED'::order_flag) ORDER BY 1)
                                     ELSE x.flags END
    WHERE x.id = o.id
    RETURNING x.handover_tries INTO o.handover_tries;
    IF o.handover_tries >= p_max_tries THEN
      v_seq := fn__order_event(o.id, 'DELIVERY', 'HANDOVER_LOCKED', v_actor, p_viewer_id);
      v_notes := array_remove(ARRAY[fn__notify_order(o.seller_id, COALESCE(o.buyer_id, o.seller_id), 'HANDOVER_LOCKED', o.id)], NULL);
      RETURN QUERY SELECT 'LOCKED', 0, o.id, o.status, o.buyer_id, o.seller_id, v_notes, v_seq;
    ELSE
      v_seq := fn__order_event(o.id, 'DELIVERY', 'WRONG_CODE', v_actor, p_viewer_id);
      RETURN QUERY SELECT 'WRONG_CODE', p_max_tries - o.handover_tries, o.id, o.status, o.buyer_id, o.seller_id,
                          '{}'::uuid[], v_seq;
    END IF;
    RETURN;
  END IF;

  UPDATE orders x SET status = 'DELIVERED', delivered_at = now(), handover_sealed = NULL WHERE x.id = o.id;
  UPDATE deliveries x SET status = 'DELIVERED', delivered_at = now(), updated_at = now() WHERE x.order_id = o.id;
  PERFORM fn__order_event(o.id, 'DELIVERY', 'DELIVERED', v_actor, p_viewer_id);
  v_seq := fn__order_event(o.id, 'ORDER', 'DELIVERED', v_actor, p_viewer_id);
  v_notes := array_remove(ARRAY[
    fn__notify_order(o.buyer_id, o.seller_id, 'ORDER_DELIVERED', o.id),
    CASE WHEN v_actor = 'AGENT' THEN fn__notify_order(o.seller_id, o.buyer_id, 'ORDER_DELIVERED', o.id) END], NULL);
  RETURN QUERY SELECT 'DELIVERED', p_max_tries - o.handover_tries, o.id, 'DELIVERED'::order_status, o.buyer_id,
                      o.seller_id, v_notes, v_seq;
END $$;
