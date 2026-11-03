-- POST /stories (BR-ST-01, Kidili K3.2). One uploaded photo or video (purpose STORY) becomes a
-- PROCESSING story; the API enqueues media_to_process after commit, and the story publishes
-- itself, for 24 hours, once its media is READY (fn_complete_media_processing). Optional text of
-- up to 200 characters is shown on it.
--
-- Idempotency-Key: a repeat with the same key and request hash returns the original story
-- (replayed = true, nothing to process); the same key with a different request is JA409.
CREATE OR REPLACE FUNCTION fn_create_story(
  p_viewer_id       uuid,
  p_media_id        uuid,
  p_text            text,
  p_idempotency_key text,
  p_request_hash    text)
RETURNS TABLE (story_id uuid, status post_status, media_to_process uuid[], replayed boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c_route constant text := 'POST /stories';
  v_replay   jsonb;
  v_story_id uuid;
  v_text     text := NULLIF(btrim(p_text), '');
  m          media_assets%ROWTYPE;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  IF p_idempotency_key IS NOT NULL THEN
    v_replay := fn__claim_idempotency_key(p_viewer_id, p_idempotency_key, c_route, p_request_hash);
    IF v_replay IS NOT NULL THEN
      RETURN QUERY
      SELECT s.id, s.status, '{}'::uuid[], true FROM stories s WHERE s.id = (v_replay->>'storyId')::uuid;
      RETURN;
    END IF;
  END IF;

  IF length(v_text) > 200 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'STORY_TEXT_TOO_LONG';
  END IF;

  SELECT * INTO m FROM media_assets a WHERE a.id = p_media_id FOR UPDATE;
  IF NOT FOUND OR m.owner_id <> p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'MEDIA_NOT_FOUND';
  END IF;
  IF m.purpose <> 'STORY' OR m.status <> 'PENDING_UPLOAD'
     OR EXISTS (SELECT 1 FROM stories s WHERE s.media_id = p_media_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'MEDIA_NOT_ATTACHABLE';
  END IF;

  INSERT INTO stories (author_id, media_id, text) VALUES (p_viewer_id, p_media_id, v_text)
  RETURNING id INTO v_story_id;
  UPDATE media_assets a SET status = 'UPLOADED', uploaded_at = now() WHERE a.id = p_media_id;

  IF p_idempotency_key IS NOT NULL THEN
    UPDATE idempotency_keys k SET response_body = jsonb_build_object('storyId', v_story_id)
    WHERE k.user_id = p_viewer_id AND k.key = p_idempotency_key;
  END IF;

  RETURN QUERY SELECT v_story_id, 'PROCESSING'::post_status, ARRAY[p_media_id], false;
END $$;
