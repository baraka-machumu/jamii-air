-- fn_get_shop_summary: GET /shop/summary?from=&to= (K6 P8, My shop → Sales summary).
-- @param {String} $1:viewerId
-- @param {String} $2:from
-- @param {String} $3:to
SELECT day::text AS day, orders_placed, orders_paid, payments, received_tzs::int AS received_tzs, orders_cancelled, orders_delivered
FROM fn_get_shop_summary($1::uuid, $2::date, $3::date);
