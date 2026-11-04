-- POST /admin/rooms/:id/close · /reopen (BR-UD-09). Close: the room's posts are gone for everyone
-- and nobody can join; members see "This room was closed for breaking the rules" and the host
-- also the reason (the note), which is how they are told why. Reopen puts it back as it was. A
-- deleted room is JA409 INVALID_STATE, as is closing a closed room or reopening an open one.
-- Logged in moderation_actions; closes p_report_id if given.
CREATE OR REPLACE FUNCTION fn_admin_set_room_closed(
  p_admin_id uuid, p_room_id uuid, p_closed boolean, p_note text, p_report_id uuid DEFAULT NULL)
RETURNS TABLE (room_id uuid, closed boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  r rooms%ROWTYPE;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  PERFORM fn__require_note(p_note);

  SELECT * INTO r FROM rooms x WHERE x.id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ROOM_NOT_FOUND';
  ELSIF r.deleted_at IS NOT NULL OR (r.closed_at IS NOT NULL) = p_closed THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;

  UPDATE rooms x SET closed_at = CASE WHEN p_closed THEN now() END,
                     closed_reason = CASE WHEN p_closed THEN btrim(p_note) END
  WHERE x.id = p_room_id;

  PERFORM fn__close_report(p_report_id, p_admin_id);
  INSERT INTO moderation_actions (admin_id, action, report_id, target_user_id, target_room_id, note)
  VALUES (p_admin_id, CASE WHEN p_closed THEN 'CLOSE_ROOM' ELSE 'REOPEN_ROOM' END::moderation_action_type,
          p_report_id, r.host_id, p_room_id, btrim(p_note));

  RETURN QUERY SELECT p_room_id, p_closed;
END $$;
