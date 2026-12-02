-- GET /orders?role=buyer|seller&status= (BR-SH-10/11, App Flow §16.8 step 6 My orders, §16.9 step 3
-- My shop → Orders): the viewer's orders as buyer, or their shop's as seller (JA403 NOT_A_SELLER
-- otherwise), newest first, keyset paging, optionally only some states. Each with its total, how many
-- items, the first item, the other side (the shop for a buyer, the buyer for a seller) and the
-- delivery's state. p_role other than BUYER or SELLER: JA400 VALIDATION_FAILED.
-- p_from / p_to (K6 P8, My shop → Transactions): only orders placed in [p_from, p_to). Each row also
-- says when it was paid and with which channel (the newest SUCCEEDED attempt), for the seller's list.
-- A seller sees an order from the moment it is placed (AWAITING_PAYMENT included, owner 2026-12-02).
CREATE OR REPLACE FUNCTION fn_get_orders(
  p_viewer_id   uuid,
  p_role        text,
  p_statuses    order_status[] DEFAULT NULL,
  p_cursor_time timestamptz    DEFAULT NULL,
  p_cursor_id   uuid           DEFAULT NULL,
  p_limit       int            DEFAULT 20,
  p_from        timestamptz    DEFAULT NULL,
  p_to          timestamptz    DEFAULT NULL)
RETURNS TABLE (
  order_id uuid, number bigint, status order_status, fulfilment fulfilment, flags order_flag[],
  total_tzs bigint, item_count int, first_item jsonb, shop jsonb, buyer jsonb,
  delivery_status delivery_status, created_at timestamptz, paid_at timestamptz, paid_channel payment_channel)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c record := fn__cursor(p_cursor_time, p_cursor_id, p_limit);
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  IF p_role NOT IN ('BUYER', 'SELLER') OR p_role IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'VALIDATION_FAILED';
  ELSIF p_role = 'SELLER' THEN
    PERFORM fn__assert_selling(p_viewer_id, false);
  END IF;

  RETURN QUERY
  SELECT o.id, o.number, o.status, o.fulfilment, o.flags, o.total_tzs,
         (SELECT count(*)::int FROM order_items i WHERE i.order_id = o.id),
         (SELECT jsonb_build_object('name', i.name, 'optionLabel', i.option_label, 'cover', i.cover, 'quantity', i.quantity)
          FROM order_items i WHERE i.order_id = o.id ORDER BY i.position LIMIT 1),
         CASE WHEN s.user_id IS NOT NULL THEN jsonb_build_object('sellerId', s.user_id, 'shopName', s.shop_name) END,
         CASE WHEN p_role = 'SELLER' THEN fn__person_json(o.buyer_id) END,
         d.status, o.created_at, o.paid_at,
         (SELECT a.channel FROM payment_attempts a
          WHERE a.order_id = o.id AND a.status = 'SUCCEEDED' ORDER BY a.settled_at DESC NULLS LAST LIMIT 1)
  FROM orders o
  LEFT JOIN sellers s ON s.user_id = o.seller_id
  LEFT JOIN deliveries d ON d.order_id = o.id
  WHERE CASE WHEN p_role = 'BUYER' THEN o.buyer_id = p_viewer_id ELSE o.seller_id = p_viewer_id END
    AND (p_statuses IS NULL OR o.status = ANY (p_statuses))
    AND (p_from IS NULL OR o.created_at >= p_from)
    AND (p_to IS NULL OR o.created_at < p_to)
    AND (o.created_at, o.id) < (c.cursor_time, c.cursor_id)
  ORDER BY o.created_at DESC, o.id DESC
  LIMIT c.page_limit;
END $$;
