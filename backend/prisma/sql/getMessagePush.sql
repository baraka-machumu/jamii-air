-- fn_get_message_push (BR-CH-02): the recipient's devices, or nothing worth sending.
-- @param {String} $1:messageId
SELECT conversation_id, sender_username::text AS sender_username, kind::text AS kind, body, is_request,
       recipient_locale, expo_push_token, device_locale
FROM fn_get_message_push($1::uuid);
