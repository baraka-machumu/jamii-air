-- fn_admin_set_user_verified (BR-UD-11): the verified mark on an account, logged.
-- @param {String} $1:adminId
-- @param {String} $2:userId
-- @param {Boolean} $3:verified
-- @param {String} $4:note
SELECT user_id, is_verified FROM fn_admin_set_user_verified($1::uuid, $2::uuid, $3::boolean, $4::text);
