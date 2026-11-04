-- fn_set_room_member (BR-UD-10): REMOVE, BAN or UNBAN, by the host.
-- @param {String} $1:viewerId
-- @param {String} $2:roomId
-- @param {String} $3:userId
-- @param {String} $4:action
SELECT user_id, is_member, banned FROM fn_set_room_member($1::uuid, $2::uuid, $3::uuid, $4::text);
