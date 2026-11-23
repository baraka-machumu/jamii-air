-- fn_seller_unlock_handover: POST /orders/:id/handover/unlock (BR-SH-18, design §9.4).
-- @param {String} $1:viewerId
-- @param {String} $2:orderId?
SELECT order_id, seq::float8 AS seq
FROM fn_seller_unlock_handover($1::uuid, $2::uuid);
