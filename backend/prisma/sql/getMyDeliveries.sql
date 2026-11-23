-- fn_get_my_deliveries: GET /me/deliveries (BR-SH-17, App Flow §16.9 step 6).
-- @param {String} $1:viewerId
-- @param {Boolean} $2:openOnly?
SELECT order_id, number::int AS number, delivery_status::text AS delivery_status, order_status::text AS order_status,
       shop, buyer, phone, address, item_count, assigned_at, updated_at
FROM fn_get_my_deliveries($1::uuid, $2::boolean);
