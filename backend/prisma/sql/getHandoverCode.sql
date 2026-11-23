-- fn_get_handover_code: GET /orders/:id/handover-code (BR-SH-18, design §9.4).
-- @param {String} $1:viewerId
-- @param {String} $2:orderId?
SELECT order_id, encode(sealed, 'hex') AS sealed, locked
FROM fn_get_handover_code($1::uuid, $2::uuid);
