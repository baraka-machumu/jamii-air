-- Publishes a PROCESSING room post once every one of its media items is READY (none for text and
-- polls): the room's post count and latest post move, and the host's own read mark with it.
-- Returns true when it published the post now, so the caller queues the members' push once.
CREATE OR REPLACE FUNCTION fn__publish_room_post(p_room_post_id uuid)
RETURNS boolean
LANGUAGE plpgsql VOLATILE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_room_id   uuid;
  v_author_id uuid;
BEGIN
  UPDATE room_posts p SET status = 'PUBLISHED', published_at = now()
  WHERE p.id = p_room_post_id AND p.status = 'PROCESSING'
    AND NOT EXISTS (SELECT 1 FROM room_post_media rm JOIN media_assets a ON a.id = rm.media_id
                    WHERE rm.room_post_id = p_room_post_id AND a.status <> 'READY')
  RETURNING p.room_id, p.author_id INTO v_room_id, v_author_id;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  UPDATE rooms r SET post_count = r.post_count + 1, last_post_at = now(),
         last_post_id = CASE WHEN r.last_post_id IS NULL OR r.last_post_id < p_room_post_id
                             THEN p_room_post_id ELSE r.last_post_id END
  WHERE r.id = v_room_id;
  UPDATE room_members m SET read_up_to = p_room_post_id
  WHERE m.room_id = v_room_id AND m.user_id = v_author_id
    AND (m.read_up_to IS NULL OR m.read_up_to < p_room_post_id);
  RETURN true;
END $$;
