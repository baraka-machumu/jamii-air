-- DELETE /stories/:id (App Flow §16.3 step 5, Kidili K3.2): the author removes their story at
-- once, for everyone. Its views go and its media is queued for deletion. Idempotent: an already
-- deleted story is fine; a story that is not the viewer's (or does not exist) is JA404.
CREATE OR REPLACE FUNCTION fn_delete_story(p_viewer_id uuid, p_story_id uuid)
RETURNS TABLE (story_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  s stories%ROWTYPE;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  SELECT * INTO s FROM stories x WHERE x.id = p_story_id AND x.author_id = p_viewer_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'STORY_NOT_FOUND';
  END IF;

  IF s.status <> 'DELETED' THEN
    UPDATE stories x SET status = 'DELETED', deleted_at = now() WHERE x.id = p_story_id;
    DELETE FROM story_views v WHERE v.story_id = p_story_id;
    PERFORM fn__queue_media_deletion(ARRAY[s.media_id]);
  END IF;

  RETURN QUERY SELECT p_story_id;
END $$;
