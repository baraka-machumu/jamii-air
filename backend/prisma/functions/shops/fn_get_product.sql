-- GET /products/:id (BR-SH-05, App Flow §16.8 step 2; Edit product, §16.9 step 3): a product on sale
-- (fn__product_on_sale), or the viewer's own that is not deleted. Its photos (the seller's own view
-- has every photo with its status; a buyer's only the ready ones), name, category, price,
-- description, options with stock, and the shop: who sells it (with Message), the one delivery fee
-- per order and whether pick-up is possible (the product allows it and the shop offers it). The
-- seller also sees why an admin hid it and whether the shop is suspended. Anything else is JA404
-- PRODUCT_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn_get_product(p_viewer_id uuid, p_product_id uuid)
RETURNS TABLE (
  product_id uuid, name varchar, category shop_category, description varchar, price_tzs bigint,
  pickup_allowed boolean, pickup_available boolean, status product_status, hidden_reason varchar,
  is_mine boolean, media jsonb, options jsonb,
  seller_id uuid, seller_username citext, seller_display_name varchar, seller_avatar_key text,
  seller_is_verified boolean, shop_name varchar, shop_region varchar, delivery_fee_tzs bigint,
  shop_suspended boolean, created_at timestamptz, updated_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_mine boolean;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  SELECT p.seller_id = p_viewer_id INTO v_mine FROM products p WHERE p.id = p_product_id AND p.status <> 'DELETED';
  IF NOT FOUND OR (NOT v_mine AND NOT fn__product_on_sale(p_viewer_id, p_product_id)) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'PRODUCT_NOT_FOUND';
  END IF;

  RETURN QUERY
  SELECT p.id, p.name, p.category, p.description, p.price_tzs,
         p.pickup_allowed, p.pickup_allowed AND s.offers_pickup,
         p.status, CASE WHEN v_mine THEN p.hidden_reason END, v_mine,
         COALESCE(fn__product_media(p.id, NOT v_mine), '[]'::jsonb), fn__product_options(p.id),
         u.id, u.username, u.display_name, av.object_key, u.is_verified,
         s.shop_name, s.region, s.delivery_fee_tzs, v_mine AND s.suspended_at IS NOT NULL,
         p.created_at, p.updated_at
  FROM products p
  JOIN sellers s ON s.user_id = p.seller_id
  JOIN users u ON u.id = p.seller_id
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE p.id = p_product_id;
END $$;
