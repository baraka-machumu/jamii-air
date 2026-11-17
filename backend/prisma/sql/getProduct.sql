-- fn_get_product (BR-SH-05, Kidili K6b): a product on sale, or your own.
-- @param {String} $1:viewerId
-- @param {String} $2:productId
SELECT product_id, name, category::text AS category, description, price_tzs::int AS price_tzs, pickup_allowed,
       pickup_available, status::text AS status, hidden_reason, is_mine, media, options,
       seller_id, seller_username::text AS seller_username, seller_display_name, seller_avatar_key, seller_is_verified,
       shop_name, shop_region, delivery_fee_tzs::int AS delivery_fee_tzs, shop_suspended, created_at, updated_at
FROM fn_get_product($1::uuid, $2::uuid);
