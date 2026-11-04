-- fn_admin_get_room (App Flow §16.11): the room, its latest posts, open reports and history.
-- @param {String} $1:adminId
-- @param {String} $2:roomId
SELECT room_id, name::text AS name, about, topic::text AS topic, avatar_key, is_listed, is_verified, member_count,
       post_count, closed_at, closed_reason, deleted_at, created_at,
       host_id, host_username::text AS host_username, host_display_name, host_status::text AS host_status, host_is_verified,
       posts, open_reports, moderation_history
FROM fn_admin_get_room($1::uuid, $2::uuid);
