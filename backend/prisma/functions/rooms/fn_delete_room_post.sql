-- DELETE /rooms/posts/:id (BR-UD-02): the host deletes one of their room's posts, in any state
-- but DELETED; its media is queued for deletion and the room's post count follows. Someone
-- else's post is JA403 NOT_ROOM_HOST; an unknown or deleted one JA404 ROOM_POST_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn_delete_room_post(p_viewer_id uuid, p_room_post_id uuid)
RETURNS TABLE (room_post_id uuid, status post_status)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  p room_posts%ROWTYPE;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  SELECT * INTO p FROM room_posts x WHERE x.id = p_room_post_id AND x.status <> 'DELETED' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ROOM_POST_NOT_FOUND';
  END IF;
  PERFORM fn__assert_room_host(p_viewer_id, p.room_id, false);

  UPDATE room_posts x SET status = 'DELETED', deleted_at = now() WHERE x.id = p_room_post_id;
  IF p.status = 'PUBLISHED' THEN
    UPDATE rooms r SET post_count = r.post_count - 1 WHERE r.id = p.room_id;
  END IF;
  PERFORM fn__queue_media_deletion(ARRAY(SELECT rm.media_id FROM room_post_media rm WHERE rm.room_post_id = p_room_post_id));

  RETURN QUERY SELECT p_room_post_id, 'DELETED'::post_status;
END $$;
