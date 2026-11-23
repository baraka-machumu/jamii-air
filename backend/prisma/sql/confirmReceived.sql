-- fn_confirm_received: POST /orders/:id/received.
-- @param {String} $1:viewerId
-- @param {String} $2:orderId?
SELECT order_id, order_status::text AS order_status, seller_id, notification_id, seq::float8 AS seq
FROM fn_confirm_received($1::uuid, $2::uuid);
