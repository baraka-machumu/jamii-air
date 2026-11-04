-- POST /rooms/:id/read (BR-UD-06, BR-UD-08): a member has seen the room up to p_up_to (null =
-- its latest post). The read mark only moves forward and never past the latest published post;
-- every post it passes gains one view, so each member counts once per post (the host's own
-- posts are already behind their mark). Not a member, or a closed room: nothing changes.
CREATE OR REPLACE FUNCTION fn_mark_room_read(p_viewer_id uuid, p_room_id uuid, p_up_to uuid)
RETURNS TABLE (read_up_to uuid, unread_count int)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  r       rooms%ROWTYPE;
  v_old   uuid;
  v_new   uuid;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  r := fn__assert_room_visible(p_viewer_id, p_room_id);

  SELECT m.read_up_to INTO v_old FROM room_members m
  WHERE m.room_id = p_room_id AND m.user_id = p_viewer_id AND m.left_at IS NULL
  FOR UPDATE;
  IF NOT FOUND OR r.closed_at IS NOT NULL OR r.last_post_id IS NULL THEN
    RETURN QUERY SELECT v_old, 0; RETURN;
  END IF;

  v_new := CASE WHEN p_up_to IS NULL OR p_up_to > r.last_post_id THEN r.last_post_id ELSE p_up_to END;
  IF v_old IS NOT NULL AND v_new <= v_old THEN
    RETURN QUERY SELECT v_old, fn__room_unread(p_room_id, v_old); RETURN;
  END IF;

  UPDATE room_posts p SET view_count = p.view_count + 1
  WHERE p.room_id = p_room_id AND p.status = 'PUBLISHED' AND p.author_id <> p_viewer_id
    AND p.id > COALESCE(v_old, '00000000-0000-0000-0000-000000000000'::uuid) AND p.id <= v_new;
  UPDATE room_members m SET read_up_to = v_new WHERE m.room_id = p_room_id AND m.user_id = p_viewer_id;

  RETURN QUERY SELECT v_new, fn__room_unread(p_room_id, v_new);
END $$;
