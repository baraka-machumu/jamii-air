-- fn_get_udaku_counts (BR-UD-06): open, unmuted rooms with posts you have not seen.
-- @param {String} $1:viewerId
SELECT unread_rooms FROM fn_get_udaku_counts($1::uuid);
