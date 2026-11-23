-- fn_add_delivery_locations: POST /deliveries/:orderId/locations.
-- @param {String} $1:viewerId
-- @param {String} $2:orderId?
-- @param {String} $3:pointsJson?
-- @param {Int} $4:maxAgeSeconds?
-- @param {Int} $5:maxAccuracyM?
SELECT order_id, kept, lat, lng, accuracy_m, at, buyer_id, seller_id
FROM fn_add_delivery_locations($1::uuid, $2::uuid, $3::text::jsonb, $4::int, $5::int);
