-- fn_get_shop_products (BR-SH-01, Kidili K6b): products on sale, newest first, limit + 1 rows.
-- @param {String} $1:viewerId
-- @param {String} $2:sellerId?
-- @param {String} $3:category?
-- @param {String} $4:query?
-- @param {DateTime} $5:cursorTime?
-- @param {String} $6:cursorId?
-- @param {Int} $7:limit
SELECT product_id, name, category::text AS category, price_tzs::int AS price_tzs, cover, in_stock,
       seller_id, seller_username::text AS seller_username, shop_name, created_at
FROM fn_get_shop_products($1::uuid, $2::uuid, $3::shop_category, $4::text, $5::timestamptz, $6::uuid, $7::int);
