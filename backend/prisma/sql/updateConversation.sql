-- fn_update_conversation (App Flow §16.7): mute, or clear the chat for the viewer.
-- @param {String} $1:viewerId
-- @param {String} $2:conversationId
-- @param {Boolean} $3:muted?
-- @param {Boolean} $4:clear?
SELECT muted, cleared_at FROM fn_update_conversation($1::uuid, $2::uuid, $3::boolean, $4::boolean);
