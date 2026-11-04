-- fn_admin_list_rooms (App Flow §16.11): newest first, limit + 1 rows.
-- @param {String} $1:adminId
-- @param {String} $2:query?
-- @param {String} $3:state?
-- @param {DateTime} $4:cursorTime?
-- @param {String} $5:cursorId?
-- @param {Int} $6:limit
SELECT room_id, name::text AS name, topic::text AS topic, avatar_key, is_listed, is_verified, member_count, post_count,
       closed_at, deleted_at, created_at, host_id, host_username::text AS host_username, open_reports
FROM fn_admin_list_rooms($1::uuid, $2::text, $3::text, $4::timestamptz, $5::uuid, $6::int);
