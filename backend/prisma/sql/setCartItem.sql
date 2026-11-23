-- fn_set_cart_item: PUT /cart/items/:optionId · DELETE /cart/items/:optionId (BR-SH-07, design §4.1).
-- @param {String} $1:viewerId
-- @param {String} $2:optionId?
-- @param {Int} $3:quantity?
-- @param {Int} $4:maxLines?
SELECT product_option_id, quantity, line_count
FROM fn_set_cart_item($1::uuid, $2::uuid, $3::int, $4::int);
