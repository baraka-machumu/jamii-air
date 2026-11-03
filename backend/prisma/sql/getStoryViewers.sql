-- fn_get_story_viewers (BR-ST-06): the author only; latest first, limit + 1 rows.
-- @param {String} $1:viewerId
-- @param {String} $2:storyId
-- @param {DateTime} $3:cursorTime?
-- @param {String} $4:cursorId?
-- @param {Int} $5:limit
SELECT user_id, username::text AS username, display_name, avatar_key, viewed_at, liked
FROM fn_get_story_viewers($1::uuid, $2::uuid, $3::timestamptz, $4::uuid, $5::int);
