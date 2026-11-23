-- fn_delivery_collected: POST /deliveries/:orderId/collected (design §9.2, App Flow §16.9 step 6).
-- @param {String} $1:viewerId
-- @param {String} $2:orderId?
SELECT order_id, delivery_status::text AS delivery_status, order_status::text AS order_status, buyer_id, seller_id,
       notification_id, seq::float8 AS seq
FROM fn_delivery_collected($1::uuid, $2::uuid);
