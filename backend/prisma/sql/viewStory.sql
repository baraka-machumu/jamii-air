-- fn_view_story (BR-ST-05/06): once per person; never the author.
-- @param {String} $1:viewerId
-- @param {String} $2:storyId
SELECT view_count, counted FROM fn_view_story($1::uuid, $2::uuid);
