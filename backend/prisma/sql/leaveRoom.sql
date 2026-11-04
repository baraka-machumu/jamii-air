-- fn_leave_room (BR-UD-03): idempotent; the host cannot leave.
-- @param {String} $1:viewerId
-- @param {String} $2:roomId
SELECT joined, member_count FROM fn_leave_room($1::uuid, $2::uuid);
