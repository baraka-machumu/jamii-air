-- Returns the author of a story the viewer may see: PUBLISHED and not yet expired, author ACTIVE,
-- no block either way, and the author public or followed (BR-ST-03, the posts rule). Anything
-- else raises JA404 STORY_NOT_FOUND, so an expired story looks like a deleted one (App Flow §16.3).
CREATE OR REPLACE FUNCTION fn__assert_story_visible(p_viewer_id uuid, p_story_id uuid)
RETURNS uuid
LANGUAGE plpgsql STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_author_id uuid;
BEGIN
  SELECT s.author_id INTO v_author_id
  FROM stories s JOIN users u ON u.id = s.author_id
  WHERE s.id = p_story_id AND s.status = 'PUBLISHED' AND s.expires_at > now() AND u.status = 'ACTIVE';

  IF NOT FOUND OR fn__is_blocked_either_way(p_viewer_id, v_author_id)
     OR NOT fn__can_see_content(p_viewer_id, v_author_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'STORY_NOT_FOUND';
  END IF;
  RETURN v_author_id;
END $$;
