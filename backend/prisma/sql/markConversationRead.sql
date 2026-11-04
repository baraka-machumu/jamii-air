-- fn_mark_conversation_read (BR-CH-03): read up to a message (the newest when NULL).
-- @param {String} $1:viewerId
-- @param {String} $2:conversationId
-- @param {String} $3:upTo?
SELECT other_id, read_up_to, my_state::text AS my_state, changed FROM fn_mark_conversation_read($1::uuid, $2::uuid, $3::uuid);
