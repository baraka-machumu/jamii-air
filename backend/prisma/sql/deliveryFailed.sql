-- fn_delivery_failed: POST /deliveries/:orderId/failed (design §9.2).
-- @param {String} $1:viewerId
-- @param {String} $2:orderId?
-- @param {String} $3:reason?
SELECT order_id, delivery_status::text AS delivery_status, buyer_id, seller_id, notification_id, seq::float8 AS seq
FROM fn_delivery_failed($1::uuid, $2::uuid, $3::text);
