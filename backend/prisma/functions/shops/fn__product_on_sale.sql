-- Whether a buyer may see a product (BR-SH-01, BR-SH-15, D-17): ACTIVE, not hidden by an admin, the
-- seller neither suspended by Kidili nor anything but an ACTIVE account, at least one photo ready,
-- and no block either way between viewer and seller. Pausing, hiding, a suspension or a block take
-- it out of Shops and its page at once.
CREATE OR REPLACE FUNCTION fn__product_on_sale(p_viewer_id uuid, p_product_id uuid)
RETURNS boolean
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM products p
    JOIN sellers s ON s.user_id = p.seller_id AND s.suspended_at IS NULL
    JOIN users u ON u.id = p.seller_id AND u.status = 'ACTIVE'
    WHERE p.id = p_product_id AND p.status = 'ACTIVE' AND p.hidden_at IS NULL
      AND EXISTS (SELECT 1 FROM product_media pm JOIN media_assets ma ON ma.id = pm.media_id
                  WHERE pm.product_id = p.id AND ma.status = 'READY')
      AND NOT fn__is_blocked_either_way(p_viewer_id, p.seller_id))
$$;
