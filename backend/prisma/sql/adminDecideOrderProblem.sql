-- fn_admin_decide_order_problem: POST /admin/orders/:id/problem/decide.
-- @param {String} $1:adminId
-- @param {String} $2:orderId?
-- @param {Boolean} $3:refunded?
-- @param {String} $4:note?
SELECT order_id, order_status::text AS order_status, buyer_id, seller_id, seq::float8 AS seq
FROM fn_admin_decide_order_problem($1::uuid, $2::uuid, $3::boolean, $4::text);
