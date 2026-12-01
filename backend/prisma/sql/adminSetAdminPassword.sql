-- fn_admin_set_admin_password (Schema §7.9, SUPER_ADMIN): JA409 INVALID_STATE for oneself.
-- @param {String} $1:adminId
-- @param {String} $2:targetId
-- @param {String} $3:newPasswordHash
-- @param {String} $4:note
SELECT admin_id FROM fn_admin_set_admin_password($1::uuid, $2::uuid, $3::text, $4::text);
