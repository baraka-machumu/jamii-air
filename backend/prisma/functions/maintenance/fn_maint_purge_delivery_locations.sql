-- Daily (job delivery.locations-purge; BR-SH-19, design §9.3; security doc SP-15): an agent's
-- positions are deleted p_days after their delivery ended (DELIVERED or FAILED), and at once for an
-- order cancelled. Kept longer only while the order has a problem raised, so an admin can look.
CREATE OR REPLACE FUNCTION fn_maint_purge_delivery_locations(p_days int DEFAULT 7)
RETURNS TABLE (deleted int)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_n int;
BEGIN
  DELETE FROM delivery_locations l USING deliveries d, orders o
  WHERE d.order_id = l.order_id AND o.id = d.order_id AND o.status <> 'PROBLEM_RAISED'
    AND (o.status = 'CANCELLED'
         OR (d.status IN ('DELIVERED', 'FAILED')
             AND COALESCE(d.delivered_at, d.failed_at) < now() - make_interval(days => GREATEST(p_days, 0))));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN QUERY SELECT v_n;
END $$;
