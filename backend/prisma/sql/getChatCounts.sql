-- fn_get_chat_counts (BR-CH-05): chats with unread messages, and requests.
-- @param {String} $1:viewerId
SELECT unread_chats, requests FROM fn_get_chat_counts($1::uuid);
