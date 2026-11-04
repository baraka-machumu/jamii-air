-- The room, when the viewer may open it and is its host (BR-UD-02, BR-UD-10). p_open_only: the
-- action needs an open room (posting, editing) and a closed one is JA409 ROOM_CLOSED. Someone
-- else's room is JA403 NOT_ROOM_HOST.
CREATE OR REPLACE FUNCTION fn__assert_room_host(p_viewer_id uuid, p_room_id uuid, p_open_only boolean)
RETURNS rooms
LANGUAGE plpgsql STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  r rooms%ROWTYPE;
BEGIN
  r := fn__assert_room_visible(p_viewer_id, p_room_id);
  IF r.host_id <> p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA403', MESSAGE = 'NOT_ROOM_HOST';
  END IF;
  IF p_open_only AND r.closed_at IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'ROOM_CLOSED';
  END IF;
  RETURN r;
END $$;
