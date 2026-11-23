-- fn_admin_unlock_handover: POST /admin/orders/:id/handover/unlock.
-- @param {String} $1:adminId
-- @param {String} $2:orderId?
-- @param {String} $3:note?
SELECT order_id, seq::float8 AS seq
FROM fn_admin_unlock_handover($1::uuid, $2::uuid, $3::text);
