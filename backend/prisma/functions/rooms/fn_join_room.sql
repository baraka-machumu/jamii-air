-- POST /rooms/:id/join (BR-UD-03). Anyone who may open the room joins it, listed or not; not a
-- closed room (JA409 ROOM_CLOSED). A first join starts reading from the room's latest post, so
-- unread begins at 0; a rejoin keeps the earlier read mark. Idempotent; member_count follows.
CREATE OR REPLACE FUNCTION fn_join_room(p_viewer_id uuid, p_room_id uuid)
RETURNS TABLE (joined boolean, member_count int)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  r       rooms%ROWTYPE;
  v_rows  int;
  v_count int;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  r := fn__assert_room_visible(p_viewer_id, p_room_id);
  IF r.closed_at IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'ROOM_CLOSED';
  END IF;

  INSERT INTO room_members AS m (room_id, user_id, read_up_to) VALUES (p_room_id, p_viewer_id, r.last_post_id)
  ON CONFLICT (room_id, user_id) DO UPDATE SET left_at = NULL, joined_at = now(), muted = false
    WHERE m.left_at IS NOT NULL AND m.banned_at IS NULL;
  GET DIAGNOSTICS v_rows = ROW_COUNT;

  UPDATE rooms x SET member_count = x.member_count + v_rows WHERE x.id = p_room_id
  RETURNING x.member_count INTO v_count;
  RETURN QUERY SELECT true, v_count;
END $$;
