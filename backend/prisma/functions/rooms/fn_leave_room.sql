-- DELETE /rooms/:id/join (BR-UD-03): a member leaves, at any time, open room or closed. The host
-- cannot leave their own room (JA422 HOST_CANNOT_LEAVE; they delete it instead). Idempotent;
-- member_count follows. The row stays with left_at, keeping the read mark for a rejoin.
CREATE OR REPLACE FUNCTION fn_leave_room(p_viewer_id uuid, p_room_id uuid)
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
  IF r.host_id = p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA422', MESSAGE = 'HOST_CANNOT_LEAVE';
  END IF;

  UPDATE room_members m SET left_at = now()
  WHERE m.room_id = p_room_id AND m.user_id = p_viewer_id AND m.left_at IS NULL;
  GET DIAGNOSTICS v_rows = ROW_COUNT;

  UPDATE rooms x SET member_count = x.member_count - v_rows WHERE x.id = p_room_id
  RETURNING x.member_count INTO v_count;
  RETURN QUERY SELECT false, v_count;
END $$;
