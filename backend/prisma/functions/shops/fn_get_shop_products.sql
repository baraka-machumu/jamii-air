-- GET /shops/products?sellerId=&category=&q=&cursor= (BR-SH-01, App Flow §16.8 step 1; a seller's
-- Shop tab on their profile, §16.10): products on sale (fn__product_on_sale's rule), newest first,
-- optionally of one shop, one category, and with p_query in the product's or the shop's name.
-- in_stock: some option still has stock. Cursor: the last row's (created_at, product_id).
CREATE OR REPLACE FUNCTION fn_get_shop_products(
  p_viewer_id   uuid,
  p_seller_id   uuid          DEFAULT NULL,
  p_category    shop_category DEFAULT NULL,
  p_query       text          DEFAULT NULL,
  p_cursor_time timestamptz   DEFAULT NULL,
  p_cursor_id   uuid          DEFAULT NULL,
  p_limit       int           DEFAULT 20)
RETURNS TABLE (
  product_id uuid, name varchar, category shop_category, price_tzs bigint, cover jsonb, in_stock boolean,
  seller_id uuid, seller_username citext, shop_name varchar, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c       record := fn__cursor(p_cursor_time, p_cursor_id, p_limit);
  v_query text   := lower(NULLIF(btrim(p_query), ''));
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  RETURN QUERY
  SELECT p.id, p.name, p.category, p.price_tzs, fn__product_cover(p.id),
         EXISTS (SELECT 1 FROM product_options o WHERE o.product_id = p.id AND o.removed_at IS NULL AND o.stock > o.reserved),
         s.user_id, u.username, s.shop_name, p.created_at
  FROM products p
  JOIN sellers s ON s.user_id = p.seller_id AND s.suspended_at IS NULL
  JOIN users u ON u.id = p.seller_id AND u.status = 'ACTIVE'
  WHERE p.status = 'ACTIVE' AND p.hidden_at IS NULL
    AND (p_seller_id IS NULL OR p.seller_id = p_seller_id)
    AND (p_category IS NULL OR p.category = p_category)
    AND (v_query IS NULL OR strpos(lower(p.name), v_query) > 0 OR strpos(lower(s.shop_name), v_query) > 0)
    AND (p.created_at, p.id) < (c.cursor_time, c.cursor_id)
    AND EXISTS (SELECT 1 FROM product_media pm JOIN media_assets ma ON ma.id = pm.media_id
                WHERE pm.product_id = p.id AND ma.status = 'READY')
    AND NOT fn__is_blocked_either_way(p_viewer_id, p.seller_id)
  ORDER BY p.created_at DESC, p.id DESC
  LIMIT c.page_limit;
END $$;
