-- fn_admin_set_product_hidden (BR-SH-15, Kidili K6b): hide or unhide, logged; closes the report if given.
-- @param {String} $1:adminId
-- @param {String} $2:productId
-- @param {Boolean} $3:hidden
-- @param {String} $4:note
-- @param {String} $5:reportId?
SELECT product_id, hidden FROM fn_admin_set_product_hidden($1::uuid, $2::uuid, $3::boolean, $4::text, $5::uuid);
