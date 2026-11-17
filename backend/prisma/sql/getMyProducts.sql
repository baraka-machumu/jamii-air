-- fn_get_my_products (BR-SH-04, Kidili K6b): the seller's own products, newest first, limit + 1 rows.
-- @param {String} $1:viewerId
-- @param {DateTime} $2:cursorTime?
-- @param {String} $3:cursorId?
-- @param {Int} $4:limit
SELECT product_id, name, category::text AS category, price_tzs::int AS price_tzs, status::text AS status, hidden_reason,
       cover, photos_processing, stock_total, option_count, created_at
FROM fn_get_my_products($1::uuid, $2::timestamptz, $3::uuid, $4::int);
