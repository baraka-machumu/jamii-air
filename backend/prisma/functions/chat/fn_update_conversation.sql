-- PUT / DELETE /chats/:id/mute and DELETE /chats/:id (App Flow §16.7 step 6, Kidili K5.2): the
-- viewer's own side of a chat. Mute: no pushes for it (the messages still arrive). Clear ("Delete
-- chat" for you): everything so far is gone for the viewer, and it leaves their list until a new
-- message arrives; the other person keeps theirs. NULL leaves a setting as it is. Members only,
-- else JA404.
CREATE OR REPLACE FUNCTION fn_update_conversation(p_viewer_id uuid, p_conversation_id uuid, p_muted boolean, p_clear boolean)
RETURNS TABLE (muted boolean, cleared_at timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  IF NOT EXISTS (SELECT 1 FROM conversation_members cm WHERE cm.conversation_id = p_conversation_id AND cm.user_id = p_viewer_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'CONVERSATION_NOT_FOUND';
  END IF;

  RETURN QUERY
  UPDATE conversation_members cm
  SET muted = COALESCE(p_muted, cm.muted),
      cleared_at = CASE WHEN p_clear THEN now() ELSE cm.cleared_at END,
      unread_count = CASE WHEN p_clear THEN 0 ELSE cm.unread_count END,
      read_up_to = CASE WHEN p_clear THEN COALESCE((SELECT cv.last_message_id FROM conversations cv WHERE cv.id = p_conversation_id), cm.read_up_to)
                        ELSE cm.read_up_to END
  WHERE cm.conversation_id = p_conversation_id AND cm.user_id = p_viewer_id
  RETURNING cm.muted, cm.cleared_at;
END $$;
