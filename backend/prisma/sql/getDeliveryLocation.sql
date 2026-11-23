-- fn_get_delivery_location: GET /orders/:id/location (BR-SH-19, design §9.3).
-- @param {String} $1:viewerId
-- @param {String} $2:orderId?
SELECT order_id, delivery_status::text AS delivery_status, lat, lng, accuracy_m, at, destination_lat, destination_lng
FROM fn_get_delivery_location($1::uuid, $2::uuid);
