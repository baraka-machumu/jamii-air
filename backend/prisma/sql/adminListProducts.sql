-- fn_admin_list_products (BR-SH-15, Kidili K6b): newest first, limit + 1 rows.
-- @param {String} $1:adminId
-- @param {String} $2:filter?
-- @param {String} $3:query?
-- @param {DateTime} $4:cursorTime?
-- @param {String} $5:cursorId?
-- @param {Int} $6:limit
SELECT product_id, name, category::text AS category, price_tzs::int AS price_tzs, status::text AS status, hidden_at, cover,
       seller_id, seller_username::text AS seller_username, shop_name, seller_suspended, open_reports, created_at
FROM fn_admin_list_products($1::uuid, $2::text, $3::text, $4::timestamptz, $5::uuid, $6::int);
