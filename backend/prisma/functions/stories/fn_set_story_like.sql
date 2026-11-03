-- PUT / DELETE /stories/:id/like (BR-ST-07, Kidili K3.2). A like is a mark on the viewer's
-- story_views row, so liking also counts as seeing it. Idempotent both ways; like_count follows.
-- Only the author learns of it (the viewers list); there is no notification. Liking your own
-- story does nothing (liked = false). JA404 if not visible, for an unlike as for a like.
CREATE OR REPLACE FUNCTION fn_set_story_like(p_viewer_id uuid, p_story_id uuid, p_liked boolean)
RETURNS TABLE (liked boolean, like_count int)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_author_id uuid;
  v_rows      int;
  v_count     int;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  v_author_id := fn__assert_story_visible(p_viewer_id, p_story_id);

  IF v_author_id = p_viewer_id THEN
    RETURN QUERY SELECT false, s.like_count FROM stories s WHERE s.id = p_story_id; RETURN;
  END IF;

  IF p_liked THEN
    INSERT INTO story_views (story_id, viewer_id) VALUES (p_story_id, p_viewer_id) ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows = 1 THEN
      UPDATE stories s SET view_count = s.view_count + 1 WHERE s.id = p_story_id;
    END IF;
    UPDATE story_views v SET liked_at = now()
    WHERE v.story_id = p_story_id AND v.viewer_id = p_viewer_id AND v.liked_at IS NULL;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    UPDATE stories s SET like_count = s.like_count + v_rows WHERE s.id = p_story_id RETURNING s.like_count INTO v_count;
  ELSE
    UPDATE story_views v SET liked_at = NULL
    WHERE v.story_id = p_story_id AND v.viewer_id = p_viewer_id AND v.liked_at IS NOT NULL;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    UPDATE stories s SET like_count = s.like_count - v_rows WHERE s.id = p_story_id RETURNING s.like_count INTO v_count;
  END IF;

  RETURN QUERY SELECT p_liked, v_count;
END $$;
