-- fn_admin_set_user_password (Schema §7.9, SUPER_ADMIN): signs the user out everywhere.
-- @param {String} $1:adminId
-- @param {String} $2:userId
-- @param {String} $3:newPasswordHash
-- @param {String} $4:note
SELECT revoked_sessions FROM fn_admin_set_user_password($1::uuid, $2::uuid, $3::text, $4::text);
