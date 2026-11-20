-- POST /deliveries/:orderId/locations (BR-SH-19, design §9.3; security doc SP-15): a batch of up to 20
-- positions from the assigned agent's phone while ON_THE_WAY, each { at, lat, lng, accuracyM }.
-- Points taken more than p_max_age_seconds ago or in the future (30 s of clock skew allowed), less
-- accurate than p_max_accuracy_m, or out of range are dropped, not refused. Returns how many were
-- kept and the newest kept point, which the API caches and publishes (delivery.location) to the
-- buyer and seller. Not the assigned agent: JA404 ORDER_NOT_FOUND; not on the way: JA409
-- INVALID_STATE; not an array of 1–20: JA400 LOCATIONS_INVALID.
CREATE OR REPLACE FUNCTION fn_add_delivery_locations(
  p_viewer_id        uuid,
  p_order_id         uuid,
  p_points           jsonb,
  p_max_age_seconds  int DEFAULT 120,
  p_max_accuracy_m   int DEFAULT 200)
RETURNS TABLE (order_id uuid, kept int, lat double precision, lng double precision, accuracy_m int,
               at timestamptz, buyer_id uuid, seller_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o      orders%ROWTYPE;
  v_kept int;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  IF jsonb_typeof(p_points) IS DISTINCT FROM 'array' OR jsonb_array_length(p_points) NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'LOCATIONS_INVALID';
  END IF;
  PERFORM fn__assert_delivery_agent(p_viewer_id, p_order_id, ARRAY['ON_THE_WAY']::delivery_status[]);
  SELECT x.* INTO o FROM orders x WHERE x.id = p_order_id;

  INSERT INTO delivery_locations (order_id, at, lat, lng, accuracy_m)
  SELECT p_order_id, v.at, v.lat, v.lng, v.acc
  FROM (
    SELECT CASE WHEN jsonb_typeof(e->'at') = 'string' AND (e->>'at') ~ '^\d{4}-\d{2}-\d{2}T'
                THEN (e->>'at')::timestamptz END AS at,
           CASE WHEN jsonb_typeof(e->'lat') = 'number' THEN (e->>'lat')::double precision END AS lat,
           CASE WHEN jsonb_typeof(e->'lng') = 'number' THEN (e->>'lng')::double precision END AS lng,
           CASE WHEN jsonb_typeof(e->'accuracyM') = 'number' THEN round((e->>'accuracyM')::numeric)::int END AS acc
    FROM jsonb_array_elements(p_points) e
    WHERE jsonb_typeof(e) = 'object'
  ) v
  WHERE v.at BETWEEN now() - make_interval(secs => p_max_age_seconds) AND now() + INTERVAL '30 seconds'
    AND v.lat BETWEEN -90 AND 90 AND v.lng BETWEEN -180 AND 180
    AND v.acc BETWEEN 0 AND p_max_accuracy_m;
  GET DIAGNOSTICS v_kept = ROW_COUNT;

  RETURN QUERY
  SELECT p_order_id, v_kept, l.lat, l.lng, l.accuracy_m::int, l.at, o.buyer_id, o.seller_id
  FROM (SELECT 1) one
  LEFT JOIN LATERAL (SELECT x.* FROM delivery_locations x WHERE x.order_id = p_order_id AND v_kept > 0
                     ORDER BY x.at DESC, x.id DESC LIMIT 1) l ON true;
END $$;
