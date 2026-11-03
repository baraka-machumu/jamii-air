-- GET /stories/:id/viewers (BR-ST-06, Kidili K3.2): who has seen your story, latest first, with
-- a heart for those who liked it. Only the author may ask, and only while the story exists for
-- them (not DELETED); anyone else gets JA404 STORY_NOT_FOUND. Viewers across a block either way,
-- and accounts no longer ACTIVE, are left out. Keyset on (viewed_at, viewer_id).
CREATE OR REPLACE FUNCTION fn_get_story_viewers(
  p_viewer_id   uuid,
  p_story_id    uuid,
  p_cursor_time timestamptz DEFAULT NULL,
  p_cursor_id   uuid        DEFAULT NULL,
  p_limit       int         DEFAULT 20)
RETURNS TABLE (
  user_id uuid, username citext, display_name varchar, avatar_key text, viewed_at timestamptz, liked boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c record := fn__cursor(p_cursor_time, p_cursor_id, p_limit);
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  IF NOT EXISTS (SELECT 1 FROM stories s WHERE s.id = p_story_id AND s.author_id = p_viewer_id AND s.status <> 'DELETED') THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'STORY_NOT_FOUND';
  END IF;

  RETURN QUERY
  SELECT u.id, u.username, u.display_name, av.object_key, v.viewed_at, v.liked_at IS NOT NULL
  FROM story_views v
  JOIN users u ON u.id = v.viewer_id AND u.status = 'ACTIVE'
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE v.story_id = p_story_id
    AND (v.viewed_at, v.viewer_id) < (c.cursor_time, c.cursor_id)
    AND NOT fn__is_blocked_either_way(p_viewer_id, v.viewer_id)
  ORDER BY v.viewed_at DESC, v.viewer_id DESC
  LIMIT c.page_limit;
END $$;
