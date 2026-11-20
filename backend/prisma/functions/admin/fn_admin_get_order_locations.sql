-- GET /admin/orders/:id/locations (BR-SH-19; security doc SP-15, SP-19): the agent's location trail
-- for an order, oldest first — only once the buyer has raised a problem on it (JA409
-- LOCATIONS_NOT_AVAILABLE otherwise), and every look is written to the audit log
-- (ORDER_LOCATIONS_VIEWED), like an ID photo. Unknown: JA404 ORDER_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn_admin_get_order_locations(p_admin_id uuid, p_order_id uuid)
RETURNS TABLE (at timestamptz, lat double precision, lng double precision, accuracy_m int)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_problem timestamptz;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  SELECT o.problem_at INTO v_problem FROM orders o WHERE o.id = p_order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  ELSIF v_problem IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'LOCATIONS_NOT_AVAILABLE';
  END IF;
  PERFORM fn__admin_audit(p_admin_id, 'ORDER_LOCATIONS_VIEWED', 'ORDER', p_order_id);
  RETURN QUERY
  SELECT l.at, l.lat, l.lng, l.accuracy_m::int FROM delivery_locations l
  WHERE l.order_id = p_order_id ORDER BY l.at, l.id;
END $$;
