-- fn_get_room_members (App Flow §16.6): the host's members or banned list, limit + 1 rows.
-- @param {String} $1:viewerId
-- @param {String} $2:roomId
-- @param {Boolean} $3:banned
-- @param {DateTime} $4:cursorTime?
-- @param {String} $5:cursorId?
-- @param {Int} $6:limit
SELECT user_id, username::text AS username, display_name, avatar_key, is_verified, is_host, since
FROM fn_get_room_members($1::uuid, $2::uuid, $3::boolean, $4::timestamptz, $5::uuid, $6::int);
