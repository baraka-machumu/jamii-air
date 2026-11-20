-- GET /me/deliveries (BR-SH-17, App Flow §16.9 step 6): the deliveries assigned to the viewer, open
-- ones (ASSIGNED, COLLECTED, ON_THE_WAY) first by when they were assigned, then — with
-- p_open_only false — the last 50 finished ones. Each with what the agent needs on the road: the
-- shop, the buyer's name, phone and address, how many items.
CREATE OR REPLACE FUNCTION fn_get_my_deliveries(p_viewer_id uuid, p_open_only boolean DEFAULT true)
RETURNS TABLE (
  order_id uuid, number bigint, delivery_status delivery_status, order_status order_status, shop jsonb,
  buyer jsonb, phone varchar, address jsonb, item_count int, assigned_at timestamptz, updated_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  RETURN QUERY
  SELECT x.* FROM (
    SELECT o.id, o.number, d.status, o.status,
           jsonb_build_object('sellerId', s.user_id, 'shopName', s.shop_name),
           fn__person_json(o.buyer_id), o.phone, o.address,
           (SELECT count(*)::int FROM order_items i WHERE i.order_id = o.id), d.assigned_at, d.updated_at
    FROM deliveries d JOIN orders o ON o.id = d.order_id
    LEFT JOIN sellers s ON s.user_id = o.seller_id
    WHERE d.agent_id = p_viewer_id AND d.status IN ('ASSIGNED', 'COLLECTED', 'ON_THE_WAY')
    ORDER BY d.assigned_at, o.id
  ) x
  UNION ALL
  SELECT y.* FROM (
    SELECT o.id, o.number, d.status, o.status,
           jsonb_build_object('sellerId', s.user_id, 'shopName', s.shop_name),
           fn__person_json(o.buyer_id), NULL::varchar, NULL::jsonb,
           (SELECT count(*)::int FROM order_items i WHERE i.order_id = o.id), d.assigned_at, d.updated_at
    FROM deliveries d JOIN orders o ON o.id = d.order_id
    LEFT JOIN sellers s ON s.user_id = o.seller_id
    WHERE NOT p_open_only AND d.agent_id = p_viewer_id AND d.status IN ('DELIVERED', 'FAILED')
    ORDER BY d.updated_at DESC, o.id
    LIMIT 50
  ) y;
END $$;
