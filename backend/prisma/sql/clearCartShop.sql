-- fn_clear_cart_shop: DELETE /cart?sellerId= (design §4.2).
-- @param {String} $1:viewerId
-- @param {String} $2:sellerId?
SELECT removed
FROM fn_clear_cart_shop($1::uuid, $2::uuid);
