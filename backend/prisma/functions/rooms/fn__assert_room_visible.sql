-- Returns a room the viewer may open (BR-UD-03, BR-UD-10): not deleted, host ACTIVE, no block
-- either way between viewer and host, and the viewer not banned from it. Listed or not (an
-- unlisted room opens by link). A closed room is returned too: its header shows the closed notice
-- and its posts are gone (BR-UD-09). Anything else is JA404 ROOM_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn__assert_room_visible(p_viewer_id uuid, p_room_id uuid)
RETURNS rooms
LANGUAGE plpgsql STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  r rooms%ROWTYPE;
BEGIN
  SELECT x.* INTO r
  FROM rooms x JOIN users h ON h.id = x.host_id
  WHERE x.id = p_room_id AND x.deleted_at IS NULL AND h.status = 'ACTIVE';

  IF NOT FOUND OR fn__is_blocked_either_way(p_viewer_id, r.host_id)
     OR EXISTS (SELECT 1 FROM room_members m
                WHERE m.room_id = p_room_id AND m.user_id = p_viewer_id AND m.banned_at IS NOT NULL) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ROOM_NOT_FOUND';
  END IF;
  RETURN r;
END $$;
