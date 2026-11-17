-- GET /admin/products/:id (BR-SH-15, App Flow §16.11, a product's page in the portal): the product in
-- any state with every photo, its options and stock, the seller and their shop (suspended or not),
-- its open reports, and what admins did to it. Unknown: JA404 PRODUCT_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn_admin_get_product(p_admin_id uuid, p_product_id uuid)
RETURNS TABLE (
  product_id uuid, name varchar, category shop_category, description varchar, price_tzs bigint,
  pickup_allowed boolean, status product_status, hidden_at timestamptz, hidden_reason varchar,
  created_at timestamptz, updated_at timestamptz, deleted_at timestamptz, media jsonb, options jsonb,
  seller_id uuid, seller_username citext, seller_display_name varchar, seller_avatar_key text,
  seller_status user_status, shop_name varchar, shop_region varchar, delivery_fee_tzs bigint,
  seller_suspended_at timestamptz, seller_suspended_reason varchar, reports jsonb, history jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  IF NOT EXISTS (SELECT 1 FROM products p WHERE p.id = p_product_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'PRODUCT_NOT_FOUND';
  END IF;

  RETURN QUERY
  SELECT p.id, p.name, p.category, p.description, p.price_tzs, p.pickup_allowed, p.status, p.hidden_at,
         p.hidden_reason, p.created_at, p.updated_at, p.deleted_at,
         COALESCE(fn__product_media(p.id, false), '[]'::jsonb), fn__product_options(p.id),
         u.id, u.username, u.display_name, av.object_key, u.status,
         s.shop_name, s.region, s.delivery_fee_tzs, s.suspended_at, s.suspended_reason,
         COALESCE((
           SELECT jsonb_agg(jsonb_build_object('reportId', r.id, 'status', r.status, 'reason', r.reason,
                    'reporterUsername', ru.username, 'createdAt', r.created_at) ORDER BY r.created_at DESC)
           FROM reports r JOIN users ru ON ru.id = r.reporter_id
           WHERE r.target_product_id = p.id AND r.status IN ('OPEN', 'REVIEWING')), '[]'::jsonb),
         COALESCE((
           SELECT jsonb_agg(jsonb_build_object('action', m.action, 'note', m.note, 'adminName', ma.display_name,
                    'createdAt', m.created_at) ORDER BY m.created_at DESC)
           FROM moderation_actions m JOIN admin_users ma ON ma.id = m.admin_id
           WHERE m.target_product_id = p.id), '[]'::jsonb)
  FROM products p
  JOIN sellers s ON s.user_id = p.seller_id
  JOIN users u ON u.id = p.seller_id
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE p.id = p_product_id;
END $$;
