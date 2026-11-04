-- fn_admin_list_seller_applications (App Flow §16.11): one state; pending oldest first, limit + 1 rows.
-- @param {String} $1:adminId
-- @param {String} $2:status
-- @param {DateTime} $3:cursorTime?
-- @param {String} $4:cursorId?
-- @param {Int} $5:limit
SELECT application_id, status::text AS status, shop_name, category::text AS category, region, created_at, reviewed_at,
       user_id, username::text AS username, display_name, avatar_key, user_status::text AS user_status,
       account_created_at, reports_against, suspended
FROM fn_admin_list_seller_applications($1::uuid, $2::seller_application_status, $3::timestamptz, $4::uuid, $5::int);
