-- fn_remove_shop_agent: DELETE /me/shop/agents/:userId (BR-SH-17, design §9.1).
-- @param {String} $1:viewerId
-- @param {String} $2:userId?
SELECT order_id, delivery_status::text AS delivery_status, seq::float8 AS seq
FROM fn_remove_shop_agent($1::uuid, $2::uuid);
