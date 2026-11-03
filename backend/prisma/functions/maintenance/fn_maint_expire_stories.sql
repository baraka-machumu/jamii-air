-- Every 15 min (BR-ST-02, TRD §19.3, Kidili K3.2): stories that ended more than an hour ago (the
-- grace period: someone who opened one just before the end can finish it) become DELETED, their
-- views go and their media is queued for deletion. Every read already filters on expires_at, so
-- this is about storage, not visibility. Also stories whose media FAILED, a day on.
--
-- A story with an open report keeps its media until the report is closed, so the moderator can
-- still see what was reported (BR-ST-08); nobody else can, since it has ended.
-- One batch per call; the worker calls it until it returns 0 (Schema §6 rule 1).
CREATE OR REPLACE FUNCTION fn_maint_expire_stories(p_batch int DEFAULT 500)
RETURNS TABLE (processed int)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_ids   uuid[];
  v_media uuid[];
BEGIN
  SELECT array_agg(x.id), array_agg(x.media_id) INTO v_ids, v_media FROM (
    SELECT s.id, s.media_id FROM stories s
    WHERE ((s.status IN ('PUBLISHED', 'HIDDEN') AND s.expires_at < now() - INTERVAL '1 hour')
           OR (s.status = 'FAILED' AND s.created_at < now() - INTERVAL '1 day'))
      AND NOT EXISTS (SELECT 1 FROM reports r WHERE r.target_story_id = s.id AND r.status IN ('OPEN', 'REVIEWING'))
    ORDER BY s.expires_at NULLS FIRST
    LIMIT GREATEST(p_batch, 1)
    FOR UPDATE SKIP LOCKED
  ) x;

  IF v_ids IS NULL THEN
    RETURN QUERY SELECT 0; RETURN;
  END IF;

  UPDATE stories s SET status = 'DELETED', deleted_at = now() WHERE s.id = ANY (v_ids);
  DELETE FROM story_views v WHERE v.story_id = ANY (v_ids);
  PERFORM fn__queue_media_deletion(v_media);

  RETURN QUERY SELECT cardinality(v_ids);
END $$;
