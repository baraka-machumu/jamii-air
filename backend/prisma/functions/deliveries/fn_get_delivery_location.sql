-- GET /orders/:id/location (BR-SH-19, design §9.3): where the parcel was last seen while ON_THE_WAY,
-- for the buyer and the seller only (security doc SP-15) — the newest point and its time, and the
-- buyer's pin when they set one, so the app can say how far away. Nothing while not on the way (the
-- row has nulls). Anyone else, or a pick-up order: JA404 ORDER_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn_get_delivery_location(p_viewer_id uuid, p_order_id uuid)
RETURNS TABLE (
  order_id uuid, delivery_status delivery_status, lat double precision, lng double precision,
  accuracy_m int, at timestamptz, destination_lat double precision, destination_lng double precision)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  IF NOT EXISTS (SELECT 1 FROM orders o JOIN deliveries d ON d.order_id = o.id
                 WHERE o.id = p_order_id AND (o.buyer_id = p_viewer_id OR o.seller_id = p_viewer_id)) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  END IF;
  RETURN QUERY
  SELECT o.id, d.status, l.lat, l.lng, l.accuracy_m::int, l.at,
         (o.address->>'lat')::double precision, (o.address->>'lng')::double precision
  FROM orders o
  JOIN deliveries d ON d.order_id = o.id
  LEFT JOIN LATERAL (SELECT x.* FROM delivery_locations x WHERE x.order_id = o.id AND d.status = 'ON_THE_WAY'
                     ORDER BY x.at DESC, x.id DESC LIMIT 1) l ON true
  WHERE o.id = p_order_id;
END $$;
