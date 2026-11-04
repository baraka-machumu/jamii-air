-- fn_admin_set_seller_suspended (D-17): suspend or reinstate a seller, logged.
-- @param {String} $1:adminId
-- @param {String} $2:userId
-- @param {Boolean} $3:suspended
-- @param {String} $4:note
SELECT user_id, suspended FROM fn_admin_set_seller_suspended($1::uuid, $2::uuid, $3::boolean, $4::text);
