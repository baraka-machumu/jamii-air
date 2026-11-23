-- fn_raise_order_problem: POST /orders/:id/problem (BR-SH-13, design §10).
-- @param {String} $1:viewerId
-- @param {String} $2:orderId?
-- @param {String} $3:details?
SELECT order_id, order_status::text AS order_status, seller_id, notification_id, seq::float8 AS seq
FROM fn_raise_order_problem($1::uuid, $2::uuid, $3::text);
