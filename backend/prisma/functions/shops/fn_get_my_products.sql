-- GET /me/products?cursor= (BR-SH-04, App Flow §16.9 step 3, My shop → Products): the seller's own
-- products that are not deleted, newest first, each with its state (ACTIVE or PAUSED, and why an
-- admin hid it), its cover (null while no photo is ready), how many photos are still being
-- processed, the options' stock in total and how many named options there are. Not a seller: JA403.
CREATE OR REPLACE FUNCTION fn_get_my_products(
  p_viewer_id   uuid,
  p_cursor_time timestamptz DEFAULT NULL,
  p_cursor_id   uuid        DEFAULT NULL,
  p_limit       int         DEFAULT 20)
RETURNS TABLE (
  product_id uuid, name varchar, category shop_category, price_tzs bigint, status product_status,
  hidden_reason varchar, cover jsonb, photos_processing int, stock_total int, option_count int,
  created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c record := fn__cursor(p_cursor_time, p_cursor_id, p_limit);
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_selling(p_viewer_id, false);

  RETURN QUERY
  SELECT p.id, p.name, p.category, p.price_tzs, p.status, p.hidden_reason, fn__product_cover(p.id),
         (SELECT count(*)::int FROM product_media pm JOIN media_assets ma ON ma.id = pm.media_id
          WHERE pm.product_id = p.id AND ma.status IN ('PENDING_UPLOAD', 'UPLOADED', 'PROCESSING')),
         (SELECT COALESCE(sum(o.stock - o.reserved), 0)::int FROM product_options o
          WHERE o.product_id = p.id AND o.removed_at IS NULL),
         (SELECT count(*)::int FROM product_options o WHERE o.product_id = p.id AND o.removed_at IS NULL AND o.label IS NOT NULL),
         p.created_at
  FROM products p
  WHERE p.seller_id = p_viewer_id AND p.status <> 'DELETED'
    AND (p.created_at, p.id) < (c.cursor_time, c.cursor_id)
  ORDER BY p.created_at DESC, p.id DESC
  LIMIT c.page_limit;
END $$;
