-- fn_get_conversation_with (BR-CH-01, 04, 08): a chat's head, by the other person or by the chat.
-- @param {String} $1:viewerId
-- @param {String} $2:otherId?
-- @param {String} $3:conversationId?
SELECT conversation_id, other_id, other_username::text AS other_username, other_display_name, other_avatar_key,
       my_state::text AS my_state, their_state::text AS their_state, muted, unread_count,
       their_read_up_to, their_delivered_up_to, can_send, blocked
FROM fn_get_conversation_with($1::uuid, $2::uuid, $3::uuid);
