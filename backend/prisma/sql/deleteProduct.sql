-- fn_delete_product (BR-SH-04, Kidili K6b): gone from Shops and My shop; its photos are deleted.
-- @param {String} $1:viewerId
-- @param {String} $2:productId
SELECT product_id FROM fn_delete_product($1::uuid, $2::uuid);
