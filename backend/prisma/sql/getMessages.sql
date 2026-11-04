-- fn_get_messages (BR-CH-01, 07): newest first, before a message id, limit + 1 rows.
-- @param {String} $1:viewerId
-- @param {String} $2:conversationId
-- @param {String} $3:beforeId?
-- @param {Int} $4:limit
SELECT message_id, sender_id, client_id, kind::text AS kind, body, created_at, deleted, media, ref_post, ref_story
FROM fn_get_messages($1::uuid, $2::uuid, $3::uuid, $4::int);
