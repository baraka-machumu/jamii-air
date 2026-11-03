-- fn_set_story_like (BR-ST-07): idempotent both ways; a like is also a view.
-- @param {String} $1:viewerId
-- @param {String} $2:storyId
-- @param {Boolean} $3:liked
SELECT liked, like_count FROM fn_set_story_like($1::uuid, $2::uuid, $3::boolean);
