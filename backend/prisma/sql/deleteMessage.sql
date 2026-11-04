-- fn_delete_message (BR-CH-07): the sender's own, for both people; idempotent.
-- @param {String} $1:viewerId
-- @param {String} $2:messageId
SELECT conversation_id, other_id, changed FROM fn_delete_message($1::uuid, $2::uuid);
