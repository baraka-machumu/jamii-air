-- POST /admin/messages/:id/remove (BR-CH-08, Kidili K5.5): an admin removes a reported message —
-- deleted for both people, as if its sender had deleted it (body cleared, photo queued for
-- deletion). Logged in moderation_actions; closes p_report_id if given. A message already deleted
-- is JA409 INVALID_STATE.
CREATE OR REPLACE FUNCTION fn_admin_remove_message(
  p_admin_id uuid, p_message_id uuid, p_note text, p_report_id uuid DEFAULT NULL)
RETURNS TABLE (message_id uuid, conversation_id uuid, sender_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  x messages%ROWTYPE;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  PERFORM fn__require_note(p_note);

  SELECT * INTO x FROM messages m WHERE m.id = p_message_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'MESSAGE_NOT_FOUND';
  ELSIF x.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;

  UPDATE messages m SET deleted_at = now(), body = NULL WHERE m.id = p_message_id;
  IF x.media_id IS NOT NULL THEN
    PERFORM fn__queue_media_deletion(ARRAY[x.media_id]);
  END IF;

  PERFORM fn__close_report(p_report_id, p_admin_id);
  INSERT INTO moderation_actions (admin_id, action, report_id, target_user_id, target_message_id, note)
  VALUES (p_admin_id, 'REMOVE_MESSAGE', p_report_id, x.sender_id, p_message_id, btrim(p_note));

  RETURN QUERY SELECT p_message_id, x.conversation_id, x.sender_id;
END $$;
