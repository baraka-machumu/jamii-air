-- fn_mark_messages_delivered (BR-CH-03): what reached the viewer's phone; one row per sender to tell.
-- @param {String} $1:viewerId
SELECT conversation_id, other_id, delivered_up_to FROM fn_mark_messages_delivered($1::uuid);
