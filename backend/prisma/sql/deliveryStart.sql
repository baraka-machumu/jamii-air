-- fn_delivery_start: POST /deliveries/:orderId/start (design §9.2–§9.3).
-- @param {String} $1:viewerId
-- @param {String} $2:orderId?
SELECT order_id, delivery_status::text AS delivery_status, buyer_id, seller_id, seq::float8 AS seq
FROM fn_delivery_start($1::uuid, $2::uuid);
