-- fn_delete_room (App Flow §16.6): the host deletes the room for everyone.
-- @param {String} $1:viewerId
-- @param {String} $2:roomId
SELECT room_id, deleted FROM fn_delete_room($1::uuid, $2::uuid);
