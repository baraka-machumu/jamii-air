-- DELETE /rooms/:id (App Flow §16.6 step 5, Delete room). The host deletes the room: gone for
-- everyone at once, open or closed; its photo and every post's media are queued for deletion. The
-- rows stay (reports point at them); the account purge removes them with the host.
CREATE OR REPLACE FUNCTION fn_delete_room(p_viewer_id uuid, p_room_id uuid)
RETURNS TABLE (room_id uuid, deleted boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  r rooms%ROWTYPE;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  r := fn__assert_room_host(p_viewer_id, p_room_id, false);

  -- Posts the host already deleted had their media queued then.
  PERFORM fn__queue_media_deletion(ARRAY(
    SELECT rm.media_id FROM room_post_media rm JOIN room_posts p ON p.id = rm.room_post_id
    WHERE p.room_id = p_room_id AND p.status <> 'DELETED'
    UNION ALL
    SELECT r.avatar_media_id WHERE r.avatar_media_id IS NOT NULL));
  UPDATE rooms x SET deleted_at = now() WHERE x.id = p_room_id;
  UPDATE room_posts p SET status = 'DELETED', deleted_at = now()
  WHERE p.room_id = p_room_id AND p.status <> 'DELETED';

  RETURN QUERY SELECT p_room_id, true;
END $$;
