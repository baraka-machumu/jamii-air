-- fn_delivery_handover: POST /deliveries/:orderId/handover.
-- @param {String} $1:viewerId
-- @param {String} $2:orderId?
-- @param {String} $3:codeHashHex?
-- @param {Int} $4:maxTries?
SELECT result, tries_left, order_id, order_status::text AS order_status, buyer_id, seller_id, notification_ids,
       seq::float8 AS seq
FROM fn_delivery_handover($1::uuid, $2::uuid, decode($3::text, 'hex'), $4::int);
