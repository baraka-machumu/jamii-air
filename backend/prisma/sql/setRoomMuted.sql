-- fn_set_room_muted (BR-UD-06): members only.
-- @param {String} $1:viewerId
-- @param {String} $2:roomId
-- @param {Boolean} $3:muted
SELECT muted FROM fn_set_room_muted($1::uuid, $2::uuid, $3::boolean);
