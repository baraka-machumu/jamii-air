-- fn_cancel_unpaid_order: POST /orders/:id/cancel (design §5.4, App Flow §16.8 step 6).
-- @param {String} $1:viewerId
-- @param {String} $2:orderId?
SELECT order_id, status::text AS status, buyer_id, seller_id, seq::float8 AS seq
FROM fn_cancel_unpaid_order($1::uuid, $2::uuid);
