-- fn_get_rooms_to_join (BR-UD-03/07): listed open rooms you have not joined, most members first.
-- @param {String} $1:viewerId
-- @param {String} $2:topic?
-- @param {String} $3:query?
-- @param {Int} $4:cursorCount?
-- @param {String} $5:cursorId?
-- @param {Int} $6:limit
SELECT room_id, name::text AS name, about, topic::text AS topic, avatar_s_key, is_verified, member_count, last_post_at,
       host_id, host_username::text AS host_username, host_display_name
FROM fn_get_rooms_to_join($1::uuid, $2::room_topic, $3::text, $4::int, $5::uuid, $6::int);
