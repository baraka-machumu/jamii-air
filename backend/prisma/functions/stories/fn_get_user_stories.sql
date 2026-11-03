-- GET /users/:id/stories (BR-ST-05, Kidili K3.2): one person's live stories, oldest first, as the
-- viewer plays them. Empty when there are none or the viewer may not see them (BR-ST-03: private
-- account not followed, a block either way, author not ACTIVE) — the same answer, so it says
-- nothing about why. Counts are the author's alone: view_count and like_count are NULL for others.
CREATE OR REPLACE FUNCTION fn_get_user_stories(p_viewer_id uuid, p_author_id uuid)
RETURNS TABLE (
  story_id uuid, text varchar, published_at timestamptz, expires_at timestamptz,
  view_count int, like_count int, viewed_by_me boolean, liked_by_me boolean,
  author_id uuid, author_username citext, author_display_name varchar, author_avatar_key text,
  media jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  IF NOT EXISTS (SELECT 1 FROM users u WHERE u.id = p_author_id AND u.status = 'ACTIVE')
     OR fn__is_blocked_either_way(p_viewer_id, p_author_id)
     OR NOT fn__can_see_content(p_viewer_id, p_author_id) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT s.id, s.text, s.published_at, s.expires_at,
         CASE WHEN s.author_id = p_viewer_id THEN s.view_count END,
         CASE WHEN s.author_id = p_viewer_id THEN s.like_count END,
         v.viewer_id IS NOT NULL, v.liked_at IS NOT NULL,
         u.id, u.username, u.display_name, av.object_key,
         jsonb_build_object(
           'id', ma.id, 'kind', ma.kind, 'blurhash', ma.blurhash,
           'feedKey', fv.object_key, 'thumbKey', tv.object_key,
           'posterKey', pv.object_key, 'videoKey', vv.object_key, 'durationMs', ma.duration_ms,
           'width', COALESCE(fv.width, vv.width), 'height', COALESCE(fv.height, vv.height))
  FROM stories s
  JOIN users u ON u.id = s.author_id
  JOIN media_assets ma ON ma.id = s.media_id
  LEFT JOIN story_views v ON v.story_id = s.id AND v.viewer_id = p_viewer_id
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  LEFT JOIN media_variants fv ON fv.media_id = ma.id AND fv.variant = 'FEED'
  LEFT JOIN media_variants tv ON tv.media_id = ma.id AND tv.variant = 'THUMB'
  LEFT JOIN media_variants pv ON pv.media_id = ma.id AND pv.variant = 'POSTER'
  LEFT JOIN media_variants vv ON vv.media_id = ma.id AND vv.variant = 'VIDEO_720'
  WHERE s.author_id = p_author_id AND s.status = 'PUBLISHED' AND s.expires_at > now()
  ORDER BY s.published_at, s.id;
END $$;
