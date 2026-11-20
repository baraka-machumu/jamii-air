-- GET /cart (BR-SH-07, design §4.1, App Flow §16.8 step 3): the buyer's cart grouped by shop, the
-- shop most recently added to first. Each group: the shop, its one delivery fee per order, whether
-- pick-up is possible (the shop offers it and every product allows it), the lines with their flags
-- (fn__cart_lines), the items total at current prices (lines off sale or out of stock left out),
-- and can_checkout — no line flagged and the shop can take payments (a Lipa code, not suspended).
CREATE OR REPLACE FUNCTION fn_get_cart(p_viewer_id uuid)
RETURNS TABLE (
  seller_id uuid, shop_name varchar, shop_username citext, shop_avatar_key text,
  delivery_fee_tzs bigint, pickup_available boolean, lines jsonb, items_tzs bigint,
  line_count int, can_checkout boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  RETURN QUERY
  SELECT g.seller_id, s.shop_name, u.username, av.object_key, s.delivery_fee_tzs,
         s.offers_pickup AND g.all_pickup, g.lines, g.items, g.n,
         NOT g.any_flag AND s.lipa_code IS NOT NULL AND s.suspended_at IS NULL
  FROM (
    SELECT l.seller_id,
           jsonb_agg(jsonb_build_object(
             'optionId', l.product_option_id, 'productId', l.product_id, 'name', l.name,
             'optionLabel', l.option_label, 'cover', l.cover, 'priceTzs', l.price_tzs,
             'addedPriceTzs', l.added_price_tzs, 'quantity', l.quantity, 'stockLeft', GREATEST(l.stock_left, 0),
             'flags', to_jsonb(l.flags)) ORDER BY l.added_at, l.product_option_id) AS lines,
           COALESCE(sum(l.price_tzs * l.quantity) FILTER (
             WHERE NOT l.flags && ARRAY['NOT_ON_SALE', 'OUT_OF_STOCK']), 0)::bigint AS items,
           count(*)::int AS n,
           bool_and(l.pickup_allowed) AS all_pickup,
           bool_or(cardinality(l.flags) > 0) AS any_flag,
           max(l.added_at) AS last_added
    FROM fn__cart_lines(p_viewer_id, NULL) l
    GROUP BY l.seller_id
  ) g
  JOIN sellers s ON s.user_id = g.seller_id
  JOIN users u ON u.id = g.seller_id
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  ORDER BY g.last_added DESC, g.seller_id;
END $$;
