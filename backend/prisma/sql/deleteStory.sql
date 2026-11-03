-- fn_delete_story (App Flow §16.3): the author's own; idempotent.
-- @param {String} $1:viewerId
-- @param {String} $2:storyId
SELECT story_id FROM fn_delete_story($1::uuid, $2::uuid);
