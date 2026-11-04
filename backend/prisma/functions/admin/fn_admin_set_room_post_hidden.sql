-- POST /admin/room-posts/:id/hide · /unhide (BR-UD-09). Hide: PUBLISHED → HIDDEN, gone for every
-- member; the host still sees it in the room with the reason (the note), which is how they are
-- told why. Unhide: HIDDEN → PUBLISHED. The room's post count follows. Logged in
-- moderation_actions; closes p_report_id if given.
CREATE OR REPLACE FUNCTION fn_admin_set_room_post_hidden(
  p_admin_id uuid, p_room_post_id uuid, p_hidden boolean, p_note text, p_report_id uuid DEFAULT NULL)
RETURNS TABLE (room_post_id uuid, status post_status)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  p room_posts%ROWTYPE;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  PERFORM fn__require_note(p_note);

  SELECT * INTO p FROM room_posts x WHERE x.id = p_room_post_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ROOM_POST_NOT_FOUND';
  ELSIF p.status <> (CASE WHEN p_hidden THEN 'PUBLISHED' ELSE 'HIDDEN' END)::post_status THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;

  IF p_hidden THEN
    UPDATE room_posts x SET status = 'HIDDEN', hidden_at = now(), hidden_reason = btrim(p_note) WHERE x.id = p_room_post_id;
    UPDATE rooms r SET post_count = r.post_count - 1 WHERE r.id = p.room_id;
  ELSE
    UPDATE room_posts x SET status = 'PUBLISHED', hidden_at = NULL, hidden_reason = NULL WHERE x.id = p_room_post_id;
    UPDATE rooms r SET post_count = r.post_count + 1 WHERE r.id = p.room_id;
  END IF;

  PERFORM fn__close_report(p_report_id, p_admin_id);
  INSERT INTO moderation_actions (admin_id, action, report_id, target_user_id, target_room_post_id, note)
  VALUES (p_admin_id, CASE WHEN p_hidden THEN 'HIDE_ROOM_POST' ELSE 'UNHIDE_ROOM_POST' END::moderation_action_type,
          p_report_id, p.author_id, p_room_post_id, btrim(p_note));

  RETURN QUERY SELECT p_room_post_id, CASE WHEN p_hidden THEN 'HIDDEN' ELSE 'PUBLISHED' END::post_status;
END $$;
