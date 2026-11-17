-- fn_set_product_paused (BR-SH-04, Kidili K6b): off sale for now, or back on sale.
-- @param {String} $1:viewerId
-- @param {String} $2:productId
-- @param {Boolean} $3:paused
SELECT product_id, status::text AS status FROM fn_set_product_paused($1::uuid, $2::uuid, $3::boolean);
