-- PUT / DELETE /rooms/:id/mute (BR-UD-06): a member turns the room's pushes off or on; the unread
-- count still shows. Not a member: JA403 NOT_A_MEMBER. Idempotent.
CREATE OR REPLACE FUNCTION fn_set_room_muted(p_viewer_id uuid, p_room_id uuid, p_muted boolean)
RETURNS TABLE (muted boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_room_visible(p_viewer_id, p_room_id);

  UPDATE room_members m SET muted = p_muted
  WHERE m.room_id = p_room_id AND m.user_id = p_viewer_id AND m.left_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA403', MESSAGE = 'NOT_A_MEMBER';
  END IF;
  RETURN QUERY SELECT p_muted;
END $$;
