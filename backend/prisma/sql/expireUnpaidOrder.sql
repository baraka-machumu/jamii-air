-- fn_expire_unpaid_order: Worker job order.payment-deadline.
-- @param {String} $1:orderId?
SELECT order_id, cancelled, buyer_id, seller_id, seq::float8 AS seq
FROM fn_expire_unpaid_order($1::uuid);
