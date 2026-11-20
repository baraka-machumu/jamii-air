-- POST /admin/orders/:id/handover/unlock (BR-SH-18; SP-19): an admin lets the handover be tried again
-- after five wrong codes, when the seller cannot (the count starts over). A note is required (JA422
-- NOTE_REQUIRED); written to moderation_actions (UNLOCK_HANDOVER) and the timeline. Not locked: JA409
-- INVALID_STATE.
CREATE OR REPLACE FUNCTION fn_admin_unlock_handover(p_admin_id uuid, p_order_id uuid, p_note text)
RETURNS TABLE (order_id uuid, seq bigint)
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
  IF NOT 'HANDOVER_LOCKED' = ANY (o.flags) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;
  UPDATE orders x SET flags = array_remove(x.flags, 'HANDOVER_LOCKED'), handover_tries = 0 WHERE x.id = o.id;
  INSERT INTO moderation_actions (admin_id, action, target_order_id, note)
  VALUES (p_admin_id, 'UNLOCK_HANDOVER', o.id, btrim(p_note));
  RETURN QUERY SELECT o.id, fn__order_event(o.id, 'DELIVERY', 'HANDOVER_UNLOCKED', 'ADMIN', p_admin_id, btrim(p_note));
END $$;
