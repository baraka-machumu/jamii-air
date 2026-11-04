-- fn_send_message (BR-CH-01, 04, 10): one message; replayed = a resend with the same client id.
-- @param {String} $1:senderId
-- @param {String} $2:recipientId
-- @param {String} $3:clientId
-- @param {String} $4:kind
-- @param {String} $5:body?
-- @param {String} $6:mediaId?
-- @param {String} $7:postId?
-- @param {String} $8:storyId?
SELECT message_id, conversation_id, created_at, replayed, recipient_state::text AS recipient_state, recipient_muted,
       media_to_process::text[] AS media_to_process
FROM fn_send_message($1::uuid, $2::uuid, $3::text, $4::message_kind, $5::text, $6::uuid, $7::uuid, $8::uuid);
