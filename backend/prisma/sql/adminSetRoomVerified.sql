-- fn_admin_set_room_verified (BR-UD-11): the verified mark on a room, logged.
-- @param {String} $1:adminId
-- @param {String} $2:roomId
-- @param {Boolean} $3:verified
-- @param {String} $4:note
SELECT room_id, is_verified FROM fn_admin_set_room_verified($1::uuid, $2::uuid, $3::boolean, $4::text);
