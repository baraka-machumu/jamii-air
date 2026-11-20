-- GET /orders/:id/handover-code (BR-SH-18, design §9.4): the buyer's handover code, as the sealed copy
-- the API made at payment; the API opens it and shows the 4 digits. Only the buyer, only until the
-- order is delivered or cancelled (the copy is erased then): JA404 HANDOVER_CODE_NOT_AVAILABLE.
-- locked: five wrong codes were typed and the seller has not unlocked it yet.
CREATE OR REPLACE FUNCTION fn_get_handover_code(p_viewer_id uuid, p_order_id uuid)
RETURNS TABLE (order_id uuid, sealed bytea, locked boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  IF NOT EXISTS (SELECT 1 FROM orders o WHERE o.id = p_order_id AND o.buyer_id = p_viewer_id
                   AND o.handover_sealed IS NOT NULL
                   AND o.status IN ('PAID', 'READY_FOR_PICKUP', 'SENT', 'PROBLEM_RAISED')) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'HANDOVER_CODE_NOT_AVAILABLE';
  END IF;
  RETURN QUERY SELECT o.id, o.handover_sealed, 'HANDOVER_LOCKED' = ANY (o.flags) FROM orders o WHERE o.id = p_order_id;
END $$;
