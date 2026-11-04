-- fn_admin_remove_message (BR-CH-08): deleted for both people, logged; closes the report if given.
-- @param {String} $1:adminId
-- @param {String} $2:messageId
-- @param {String} $3:note
-- @param {String} $4:reportId?
SELECT message_id, conversation_id, sender_id FROM fn_admin_remove_message($1::uuid, $2::uuid, $3::text, $4::uuid);
