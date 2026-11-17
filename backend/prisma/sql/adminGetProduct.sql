-- fn_admin_get_product (BR-SH-15, Kidili K6b): a product in any state, its shop, reports and history.
-- @param {String} $1:adminId
-- @param {String} $2:productId
SELECT product_id, name, category::text AS category, description, price_tzs::int AS price_tzs, pickup_allowed,
       status::text AS status, hidden_at, hidden_reason, created_at, updated_at, deleted_at, media, options,
       seller_id, seller_username::text AS seller_username, seller_display_name, seller_avatar_key,
       seller_status::text AS seller_status, shop_name, shop_region, delivery_fee_tzs::int AS delivery_fee_tzs,
       seller_suspended_at, seller_suspended_reason, reports, history
FROM fn_admin_get_product($1::uuid, $2::uuid);
