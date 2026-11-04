-- POST /rooms/:id/posts (BR-UD-02, BR-UD-05). Only the host posts, in an open room:
--   TEXT   body (≤ 2000), no media
--   PHOTO  1–10 photos (uploads with purpose ROOM_POST), body optional
--   VIDEO  exactly one video (purpose ROOM_POST, ≤ 60 s like posts), body optional
--   POLL   body is the question (≤ 300), 2–4 distinct options of ≤ 80, no media
-- Text and polls publish at once (published = true: the API queues the members' push); photos
-- and videos are PROCESSING until their media is READY (fn_complete_media_processing), and the
-- worker queues the push then. JA400 ROOM_POST_INVALID for any other shape.
--
-- Idempotency-Key: a repeat with the same key and request hash returns the original post
-- (replayed = true, nothing to process or push); the same key with a different request is JA409.
CREATE OR REPLACE FUNCTION fn_create_room_post(
  p_viewer_id       uuid,
  p_room_id         uuid,
  p_kind            room_post_kind,
  p_body            text,
  p_media_ids       uuid[],
  p_poll_options    text[],
  p_idempotency_key text,
  p_request_hash    text)
RETURNS TABLE (room_post_id uuid, status post_status, media_to_process uuid[], published boolean, replayed boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c_route  constant text := 'POST /rooms/:id/posts';
  v_replay  jsonb;
  v_id      uuid;
  v_body    text := NULLIF(btrim(p_body), '');
  v_media   uuid[] := COALESCE(p_media_ids, '{}');
  v_options text[];
  v_media_r record;
  v_kind    media_kind := CASE WHEN p_kind = 'VIDEO' THEN 'VIDEO'::media_kind ELSE 'IMAGE'::media_kind END;
  v_pub     boolean := false;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_room_host(p_viewer_id, p_room_id, true);

  IF p_idempotency_key IS NOT NULL THEN
    v_replay := fn__claim_idempotency_key(p_viewer_id, p_idempotency_key, c_route, p_request_hash);
    IF v_replay IS NOT NULL THEN
      RETURN QUERY
      SELECT p.id, p.status, '{}'::uuid[], false, true FROM room_posts p WHERE p.id = (v_replay->>'roomPostId')::uuid;
      RETURN;
    END IF;
  END IF;

  SELECT array_agg(btrim(o) ORDER BY ord) INTO v_options
  FROM unnest(COALESCE(p_poll_options, '{}')) WITH ORDINALITY AS t(o, ord);
  v_options := COALESCE(v_options, '{}');

  IF length(v_body) > 2000
     OR (p_kind IN ('TEXT', 'POLL') AND (v_body IS NULL OR cardinality(v_media) > 0))
     OR (p_kind <> 'POLL' AND cardinality(v_options) > 0)
     OR (p_kind = 'PHOTO' AND cardinality(v_media) NOT BETWEEN 1 AND 10)
     OR (p_kind = 'VIDEO' AND cardinality(v_media) <> 1) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'ROOM_POST_INVALID';
  END IF;
  IF p_kind = 'POLL' AND (length(v_body) > 300 OR cardinality(v_options) NOT BETWEEN 2 AND 4
       OR EXISTS (SELECT 1 FROM unnest(v_options) o WHERE length(o) NOT BETWEEN 1 AND 80)
       OR (SELECT count(DISTINCT lower(o)) FROM unnest(v_options) o) <> cardinality(v_options)) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'POLL_OPTIONS_INVALID';
  END IF;

  IF cardinality(v_media) > 0 THEN
    IF (SELECT count(DISTINCT x) FROM unnest(v_media) x) <> cardinality(v_media) THEN
      RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'MEDIA_NOT_ATTACHABLE';
    END IF;
    FOR v_media_r IN
      SELECT m.id, m.owner_id, m.purpose, m.status, m.kind FROM media_assets m
      WHERE m.id = ANY (v_media) ORDER BY m.id FOR UPDATE
    LOOP
      IF v_media_r.owner_id <> p_viewer_id THEN
        RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'MEDIA_NOT_FOUND';
      END IF;
      IF v_media_r.purpose <> 'ROOM_POST' OR v_media_r.status <> 'PENDING_UPLOAD' OR v_media_r.kind <> v_kind
         OR EXISTS (SELECT 1 FROM room_post_media rm WHERE rm.media_id = v_media_r.id) THEN
        RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'MEDIA_NOT_ATTACHABLE';
      END IF;
    END LOOP;
    IF (SELECT count(*) FROM media_assets m WHERE m.id = ANY (v_media)) <> cardinality(v_media) THEN
      RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'MEDIA_NOT_FOUND';
    END IF;
  END IF;

  INSERT INTO room_posts (room_id, author_id, kind, body) VALUES (p_room_id, p_viewer_id, p_kind, v_body)
  RETURNING id INTO v_id;

  INSERT INTO room_post_media (room_post_id, media_id, position)
  SELECT v_id, t.media_id, (t.ord - 1)::smallint FROM unnest(v_media) WITH ORDINALITY AS t(media_id, ord);
  UPDATE media_assets m SET status = 'UPLOADED', uploaded_at = now() WHERE m.id = ANY (v_media);

  INSERT INTO room_poll_options (room_post_id, position, label)
  SELECT v_id, (t.ord - 1)::smallint, t.label FROM unnest(v_options) WITH ORDINALITY AS t(label, ord);

  IF cardinality(v_media) = 0 THEN
    v_pub := fn__publish_room_post(v_id);
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    UPDATE idempotency_keys k SET response_body = jsonb_build_object('roomPostId', v_id)
    WHERE k.user_id = p_viewer_id AND k.key = p_idempotency_key;
  END IF;

  RETURN QUERY SELECT p.id, p.status, v_media, v_pub, false FROM room_posts p WHERE p.id = v_id;
END $$;
