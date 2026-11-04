-- fn_delete_room_post (BR-UD-02): the host only.
-- @param {String} $1:viewerId
-- @param {String} $2:roomPostId
SELECT room_post_id, status::text AS status FROM fn_delete_room_post($1::uuid, $2::uuid);
