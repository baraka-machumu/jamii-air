-- fn_answer_message_request (BR-CH-04): accept or delete a request.
-- @param {String} $1:viewerId
-- @param {String} $2:conversationId
-- @param {Boolean} $3:accept
SELECT other_id, state::text AS state, changed FROM fn_answer_message_request($1::uuid, $2::uuid, $3::boolean);
