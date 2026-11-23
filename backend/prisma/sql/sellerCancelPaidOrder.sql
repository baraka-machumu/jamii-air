-- fn_seller_cancel_paid_order: POST /orders/:id/seller-cancel.
-- @param {String} $1:viewerId
-- @param {String} $2:orderId?
-- @param {String} $3:reason?
SELECT order_id, order_status::text AS order_status, flags::text[] AS flags, buyer_id, agent_id, notification_id,
       seq::float8 AS seq
FROM fn_seller_cancel_paid_order($1::uuid, $2::uuid, $3::text);
