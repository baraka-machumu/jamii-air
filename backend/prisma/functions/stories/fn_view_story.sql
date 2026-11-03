-- POST /stories/:id/view (BR-ST-05/06, Kidili K3.2): the viewer has seen a story. Once per person
-- (TRD §19.3): the first call adds a story_views row and +1 on stories.view_count; repeats change
-- nothing. The author's own views are not counted (counted = false). JA404 if not visible.
CREATE OR REPLACE FUNCTION fn_view_story(p_viewer_id uuid, p_story_id uuid)
RETURNS TABLE (view_count int, counted boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_author_id uuid;
  v_rows      int := 0;
  v_count     int;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  v_author_id := fn__assert_story_visible(p_viewer_id, p_story_id);

  IF v_author_id <> p_viewer_id THEN
    INSERT INTO story_views (story_id, viewer_id) VALUES (p_story_id, p_viewer_id) ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
  END IF;

  IF v_rows = 1 THEN
    UPDATE stories s SET view_count = s.view_count + 1 WHERE s.id = p_story_id RETURNING s.view_count INTO v_count;
  ELSE
    SELECT s.view_count INTO v_count FROM stories s WHERE s.id = p_story_id;
  END IF;

  RETURN QUERY SELECT v_count, v_rows = 1;
END $$;
