-- GET /shops/:sellerId (App Flow §16.9 step 5, §16.10): a seller's shop card for their profile and
-- Shop tab: the shop's name, category and region, the delivery fee per order, pick-up, and how many
-- products are on sale. Not a seller, a suspended shop or account, or a block either way: JA404
-- SHOP_NOT_FOUND. The seller always sees their own (suspended = true while Kidili has suspended it).
CREATE OR REPLACE FUNCTION fn_get_shop(p_viewer_id uuid, p_seller_id uuid)
RETURNS TABLE (
  seller_id uuid, username citext, display_name varchar, avatar_key text, is_verified boolean,
  shop_name varchar, category shop_category, region varchar, delivery_fee_tzs bigint, offers_pickup boolean,
  products_on_sale int, is_mine boolean, suspended boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  IF NOT EXISTS (
    SELECT 1 FROM sellers s JOIN users u ON u.id = s.user_id
    WHERE s.user_id = p_seller_id
      AND (p_seller_id = p_viewer_id
           OR (s.suspended_at IS NULL AND u.status = 'ACTIVE' AND NOT fn__is_blocked_either_way(p_viewer_id, p_seller_id)))) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'SHOP_NOT_FOUND';
  END IF;

  RETURN QUERY
  SELECT u.id, u.username, u.display_name, av.object_key, u.is_verified,
         s.shop_name, s.category, s.region, s.delivery_fee_tzs, s.offers_pickup,
         (SELECT count(*)::int FROM products p WHERE p.seller_id = s.user_id AND fn__product_on_sale(p_viewer_id, p.id)),
         p_seller_id = p_viewer_id, s.suspended_at IS NOT NULL
  FROM sellers s
  JOIN users u ON u.id = s.user_id
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE s.user_id = p_seller_id;
END $$;
