-- fn_mark_room_read (BR-UD-06/08): the read mark moves forward; views follow.
-- @param {String} $1:viewerId
-- @param {String} $2:roomId
-- @param {String} $3:upTo?
SELECT read_up_to, unread_count FROM fn_mark_room_read($1::uuid, $2::uuid, $3::uuid);
