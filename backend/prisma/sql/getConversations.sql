-- fn_get_conversations (BR-CH-05): ALL, UNREAD or REQUESTS, latest first, limit + 1 rows.
-- @param {String} $1:viewerId
-- @param {String} $2:filter
-- @param {DateTime} $3:cursorTime?
-- @param {String} $4:cursorId?
-- @param {Int} $5:limit
SELECT conversation_id, last_message_at, my_state::text AS my_state, unread_count, muted,
       other_id, other_username::text AS other_username, other_display_name, other_avatar_key,
       last_message_id, last_sender_id, last_kind::text AS last_kind, last_body, last_deleted,
       their_read_up_to, their_delivered_up_to
FROM fn_get_conversations($1::uuid, $2::text, $3::timestamptz, $4::uuid, $5::int);
