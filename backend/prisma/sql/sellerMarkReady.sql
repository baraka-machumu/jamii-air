-- fn_seller_mark_ready: POST /orders/:id/ready (BR-SH-11, design §6.1).
-- @param {String} $1:viewerId
-- @param {String} $2:orderId?
SELECT order_id, order_status::text AS order_status, buyer_id, notification_id, seq::float8 AS seq
FROM fn_seller_mark_ready($1::uuid, $2::uuid);
