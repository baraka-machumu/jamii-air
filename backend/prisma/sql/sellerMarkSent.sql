-- fn_seller_mark_sent: POST /orders/:id/mark-sent (design §9.1).
-- @param {String} $1:viewerId
-- @param {String} $2:orderId?
SELECT order_id, delivery_status::text AS delivery_status, order_status::text AS order_status, buyer_id,
       notification_id, seq::float8 AS seq
FROM fn_seller_mark_sent($1::uuid, $2::uuid);
