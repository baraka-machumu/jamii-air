-- Checks a room photo the way fn_update_profile checks an avatar (BR-UD-01): the viewer's own
-- media with purpose AVATAR that has not failed and is not someone's avatar or another room's
-- photo already (p_room_id: the room being edited, whose own photo is fine). A just-uploaded one is
-- marked UPLOADED; the API enqueues its processing (a no-op for READY media).
CREATE OR REPLACE FUNCTION fn__attach_room_avatar(p_viewer_id uuid, p_media_id uuid, p_room_id uuid)
RETURNS void
LANGUAGE plpgsql VOLATILE
SET search_path = public, pg_temp
AS $$
DECLARE
  m media_assets%ROWTYPE;
BEGIN
  SELECT * INTO m FROM media_assets a WHERE a.id = p_media_id FOR UPDATE;
  IF NOT FOUND OR m.owner_id <> p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'MEDIA_NOT_FOUND';
  END IF;
  IF m.purpose <> 'AVATAR' OR m.status IN ('FAILED', 'DELETED')
     OR EXISTS (SELECT 1 FROM users u WHERE u.avatar_media_id = p_media_id)
     OR EXISTS (SELECT 1 FROM rooms r WHERE r.avatar_media_id = p_media_id AND r.id IS DISTINCT FROM p_room_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'MEDIA_NOT_ATTACHABLE';
  END IF;
  UPDATE media_assets a SET status = 'UPLOADED', uploaded_at = now() WHERE a.id = p_media_id AND a.status = 'PENDING_UPLOAD';
END $$;
