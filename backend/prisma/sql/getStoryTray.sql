-- fn_get_story_tray (BR-ST-04): you first, then people you follow with a live story, unseen first.
-- @param {String} $1:viewerId
SELECT author_id, author_username::text AS author_username, author_display_name, author_avatar_key, is_me,
       story_count, unseen_count, latest_at, processing
FROM fn_get_story_tray($1::uuid);
