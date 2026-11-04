-- fn_update_room (App Flow §16.6): the host changes only the keys present in the patch.
-- @param {String} $1:viewerId
-- @param {String} $2:roomId
-- @param {Json} $3:patch
SELECT room_id, avatar_to_process::text[] AS avatar_to_process
FROM fn_update_room($1::uuid, $2::uuid, $3::jsonb);
