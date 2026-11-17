-- GET /admin/products?filter=&q=&cursor= (BR-SH-15, App Flow §16.11, portal Shops → Products): every
-- product, newest first, with its state, cover, shop, whether the shop is suspended and its open
-- reports. p_filter: NULL = all but deleted; HIDDEN = hidden by an admin; REPORTED = with an open
-- report; DELETED = deleted by the seller. p_query matches the product's or the shop's name or the
-- seller's username. Anything else in p_filter is JA400 INVALID_FILTER.
CREATE OR REPLACE FUNCTION fn_admin_list_products(
  p_admin_id    uuid,
  p_filter      text        DEFAULT NULL,
  p_query       text        DEFAULT NULL,
  p_cursor_time timestamptz DEFAULT NULL,
  p_cursor_id   uuid        DEFAULT NULL,
  p_limit       int         DEFAULT 20)
RETURNS TABLE (
  product_id uuid, name varchar, category shop_category, price_tzs bigint, status product_status,
  hidden_at timestamptz, cover jsonb, seller_id uuid, seller_username citext, shop_name varchar,
  seller_suspended boolean, open_reports int, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c       record := fn__cursor(p_cursor_time, p_cursor_id, p_limit);
  v_query text   := lower(NULLIF(btrim(p_query), ''));
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  IF p_filter IS NOT NULL AND p_filter NOT IN ('HIDDEN', 'REPORTED', 'DELETED') THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'INVALID_FILTER';
  END IF;

  RETURN QUERY
  SELECT p.id, p.name, p.category, p.price_tzs, p.status, p.hidden_at, fn__product_cover(p.id),
         u.id, u.username, s.shop_name, s.suspended_at IS NOT NULL,
         (SELECT count(*)::int FROM reports r WHERE r.target_product_id = p.id AND r.status IN ('OPEN', 'REVIEWING')),
         p.created_at
  FROM products p
  JOIN sellers s ON s.user_id = p.seller_id
  JOIN users u ON u.id = p.seller_id
  WHERE (CASE p_filter
           WHEN 'HIDDEN' THEN p.hidden_at IS NOT NULL AND p.status <> 'DELETED'
           WHEN 'REPORTED' THEN EXISTS (SELECT 1 FROM reports r WHERE r.target_product_id = p.id
                                          AND r.status IN ('OPEN', 'REVIEWING'))
           WHEN 'DELETED' THEN p.status = 'DELETED'
           ELSE p.status <> 'DELETED' END)
    AND (v_query IS NULL OR strpos(lower(p.name), v_query) > 0 OR strpos(lower(s.shop_name), v_query) > 0
         OR strpos(lower(u.username::text), v_query) > 0)
    AND (p.created_at, p.id) < (c.cursor_time, c.cursor_id)
  ORDER BY p.created_at DESC, p.id DESC
  LIMIT c.page_limit;
END $$;
