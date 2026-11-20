-- GET /admin/orders?status=&flag=&q=&cursor= (BR-SH-14, design §14, portal Shops → Orders): every
-- order, newest first, optionally in one state and / or with one flag (REFUND_OWED, DOUBLE_PAID,
-- HANDOVER_LOCKED). p_query matches the order number (with or without #), the shop's name, or the
-- buyer's or seller's username.
CREATE OR REPLACE FUNCTION fn_admin_list_orders(
  p_admin_id    uuid,
  p_status      order_status DEFAULT NULL,
  p_flag        order_flag   DEFAULT NULL,
  p_query       text         DEFAULT NULL,
  p_cursor_time timestamptz  DEFAULT NULL,
  p_cursor_id   uuid         DEFAULT NULL,
  p_limit       int          DEFAULT 20)
RETURNS TABLE (
  order_id uuid, number bigint, status order_status, fulfilment fulfilment, flags order_flag[],
  total_tzs bigint, item_count int, buyer_id uuid, buyer_username citext, seller_id uuid,
  seller_username citext, shop_name varchar, bill_status bill_status, delivery_status delivery_status,
  created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c       record := fn__cursor(p_cursor_time, p_cursor_id, p_limit);
  v_query text   := lower(NULLIF(btrim(p_query), ''));
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);

  RETURN QUERY
  SELECT o.id, o.number, o.status, o.fulfilment, o.flags, o.total_tzs,
         (SELECT count(*)::int FROM order_items i WHERE i.order_id = o.id),
         bu.id, bu.username, su.id, su.username, s.shop_name, b.status, d.status, o.created_at
  FROM orders o
  LEFT JOIN users bu ON bu.id = o.buyer_id
  LEFT JOIN users su ON su.id = o.seller_id
  LEFT JOIN sellers s ON s.user_id = o.seller_id
  LEFT JOIN payment_bills b ON b.order_id = o.id
  LEFT JOIN deliveries d ON d.order_id = o.id
  WHERE (p_status IS NULL OR o.status = p_status)
    AND (p_flag IS NULL OR p_flag = ANY (o.flags))
    AND (v_query IS NULL OR o.number::text = ltrim(v_query, '#')
         OR strpos(lower(s.shop_name), v_query) > 0
         OR strpos(lower(bu.username::text), v_query) > 0 OR strpos(lower(su.username::text), v_query) > 0)
    AND (o.created_at, o.id) < (c.cursor_time, c.cursor_id)
  ORDER BY o.created_at DESC, o.id DESC
  LIMIT c.page_limit;
END $$;
