-- fn_assign_delivery: POST /orders/:id/assign (BR-SH-17, design §9.1–§9.2).
-- @param {String} $1:viewerId
-- @param {String} $2:orderId?
-- @param {String} $3:agentId?
SELECT order_id, delivery_status::text AS delivery_status, agent_id, buyer_id, notification_id, seq::float8 AS seq
FROM fn_assign_delivery($1::uuid, $2::uuid, $3::uuid);
