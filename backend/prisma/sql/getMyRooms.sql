-- fn_get_my_rooms (BR-UD-07): your rooms, latest post first, limit + 1 rows.
-- @param {String} $1:viewerId
-- @param {DateTime} $2:cursorTime?
-- @param {String} $3:cursorId?
-- @param {Int} $4:limit
SELECT room_id, name::text AS name, avatar_s_key, is_verified, member_count, is_host, muted, closed,
       last_post_kind::text AS last_post_kind, last_post_preview, last_post_at, unread_count, sort_at
FROM fn_get_my_rooms($1::uuid, $2::timestamptz, $3::uuid, $4::int);
