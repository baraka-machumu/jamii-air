-- One Activity row about an order (design §12; BR-SH-10). Returns its id for the API to queue the
-- push, or null when either person's account is gone (the order outlives an erased account).
CREATE OR REPLACE FUNCTION fn__notify_order(
  p_recipient_id uuid,
  p_actor_id     uuid,
  p_type         notification_type,
  p_order_id     uuid)
RETURNS uuid
LANGUAGE plpgsql VOLATILE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF p_recipient_id IS NULL OR p_actor_id IS NULL THEN
    RETURN NULL;
  END IF;
  INSERT INTO notifications (recipient_id, actor_id, type, order_id)
  VALUES (p_recipient_id, p_actor_id, p_type, p_order_id)
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;
