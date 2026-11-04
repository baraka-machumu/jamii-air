-- fn_admin_get_seller_id_photo (TRD §19.5): the private key to presign; every look is audit-logged.
-- @param {String} $1:adminId
-- @param {String} $2:applicationId
SELECT object_key FROM fn_admin_get_seller_id_photo($1::uuid, $2::uuid);
