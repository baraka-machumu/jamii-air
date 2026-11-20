-- The delivery an agent acts on (design §9; security doc SP-08): locks the order and its delivery and
-- checks the viewer is the one assigned to it, and that the delivery is in one of p_states. Another
-- person's, or no delivery: JA404 ORDER_NOT_FOUND; the wrong state: JA409 INVALID_STATE.
CREATE OR REPLACE FUNCTION fn__assert_delivery_agent(p_viewer_id uuid, p_order_id uuid, p_states delivery_status[])
RETURNS deliveries
LANGUAGE plpgsql VOLATILE
SET search_path = public, pg_temp
AS $$
DECLARE
  d deliveries%ROWTYPE;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__lock_order(p_order_id);
  SELECT x.* INTO d FROM deliveries x WHERE x.order_id = p_order_id FOR UPDATE;
  IF NOT FOUND OR d.agent_id IS DISTINCT FROM p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  ELSIF NOT d.status = ANY (p_states) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;
  RETURN d;
END $$;
