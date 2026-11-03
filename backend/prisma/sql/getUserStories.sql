-- fn_get_user_stories (BR-ST-05): one person's live stories, oldest first; empty if not visible.
-- @param {String} $1:viewerId
-- @param {String} $2:authorId
SELECT story_id, text, published_at, expires_at, view_count, like_count, viewed_by_me, liked_by_me,
       author_id, author_username::text AS author_username, author_display_name, author_avatar_key, media
FROM fn_get_user_stories($1::uuid, $2::uuid);
