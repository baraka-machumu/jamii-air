-- fn_admin_get_order_locations: GET /admin/orders/:id/locations.
-- @param {String} $1:adminId
-- @param {String} $2:orderId?
SELECT at, lat, lng, accuracy_m
FROM fn_admin_get_order_locations($1::uuid, $2::uuid);
