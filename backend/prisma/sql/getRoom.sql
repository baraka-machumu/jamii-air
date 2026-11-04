-- fn_get_room (App Flow §16.6): the header and the viewer's place in the room.
-- @param {String} $1:viewerId
-- @param {String} $2:roomId
SELECT room_id, name::text AS name, about, topic::text AS topic, avatar_s_key, avatar_m_key, is_listed, is_verified,
       member_count, post_count, created_at, closed, closed_reason,
       host_id, host_username::text AS host_username, host_display_name, host_avatar_key, host_is_verified,
       is_host, is_member, muted, unread_count
FROM fn_get_room($1::uuid, $2::uuid);
