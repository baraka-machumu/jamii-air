-- GET /orders/:id/events?after=<seq> (design §7.3): an order's timeline after the seq the app last
-- saw, oldest first, at most p_limit (1–200) — how the app catches up after a reconnect. The buyer
-- and seller see every event; the agent only order and delivery events. An admin's note is not shown
-- (the portal has it). Anyone else: JA404 ORDER_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn_get_order_events(p_viewer_id uuid, p_order_id uuid, p_after bigint DEFAULT 0, p_limit int DEFAULT 100)
RETURNS TABLE (seq bigint, kind order_event_kind, status varchar, actor order_actor, note varchar, data jsonb, at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_agent boolean;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  SELECT o.buyer_id IS DISTINCT FROM p_viewer_id AND o.seller_id IS DISTINCT FROM p_viewer_id
  INTO v_agent
  FROM orders o LEFT JOIN deliveries d ON d.order_id = o.id
  WHERE o.id = p_order_id
    AND (o.buyer_id = p_viewer_id OR o.seller_id = p_viewer_id OR d.agent_id = p_viewer_id);
  IF v_agent IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  END IF;

  RETURN QUERY
  SELECT e.id, e.kind, e.status, e.actor, CASE WHEN e.actor = 'ADMIN' THEN NULL ELSE e.note END, e.data, e.at
  FROM order_events e
  WHERE e.order_id = p_order_id AND e.id > COALESCE(p_after, 0)
    AND (NOT v_agent OR e.kind <> 'PAYMENT')
  ORDER BY e.id
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 100), 1), 200);
END $$;
