-- fn_admin_decide_seller_application (BR-SH-03): approve, or reject with the reason; notifies the applicant.
-- @param {String} $1:adminId
-- @param {String} $2:applicationId
-- @param {Boolean} $3:approve
-- @param {String} $4:note
SELECT application_id, status::text AS status, user_id, notification_id
FROM fn_admin_decide_seller_application($1::uuid, $2::uuid, $3::boolean, $4::text);
