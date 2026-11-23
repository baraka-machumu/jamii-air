-- fn_admin_record_refund: POST /admin/orders/:id/refund-recorded.
-- @param {String} $1:adminId
-- @param {String} $2:orderId?
-- @param {String} $3:note?
SELECT order_id, order_status::text AS order_status, flags::text[] AS flags, buyer_id, seller_id, seq::float8 AS seq
FROM fn_admin_record_refund($1::uuid, $2::uuid, $3::text);
