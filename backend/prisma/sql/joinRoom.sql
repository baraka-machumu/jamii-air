-- fn_join_room (BR-UD-03): idempotent; member_count follows.
-- @param {String} $1:viewerId
-- @param {String} $2:roomId
SELECT joined, member_count FROM fn_join_room($1::uuid, $2::uuid);
