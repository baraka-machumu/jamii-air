-- DELETE /messages/:id (BR-CH-07, Kidili K5.2): the sender deletes their message for both people.
-- The row stays as "deleted" with its body cleared and its photo queued for deletion, so the chat
-- keeps its place. Idempotent; someone else's message, or none, is JA404. Returns the chat and the
-- other person, for the `message.deleted` event.
CREATE OR REPLACE FUNCTION fn_delete_message(p_viewer_id uuid, p_message_id uuid)
RETURNS TABLE (conversation_id uuid, other_id uuid, changed boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  x messages%ROWTYPE;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  SELECT * INTO x FROM messages m WHERE m.id = p_message_id AND m.sender_id = p_viewer_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'MESSAGE_NOT_FOUND';
  END IF;

  IF x.deleted_at IS NULL THEN
    UPDATE messages m SET deleted_at = now(), body = NULL WHERE m.id = p_message_id;
    IF x.media_id IS NOT NULL THEN
      PERFORM fn__queue_media_deletion(ARRAY[x.media_id]);
    END IF;
    -- An unread message that is gone no longer counts.
    UPDATE conversation_members cm SET unread_count = GREATEST(cm.unread_count - 1, 0)
    WHERE cm.conversation_id = x.conversation_id AND cm.user_id <> p_viewer_id
      AND (cm.read_up_to IS NULL OR cm.read_up_to < x.id) AND cm.unread_count > 0;
  END IF;

  RETURN QUERY
  SELECT x.conversation_id, them.user_id, x.deleted_at IS NULL
  FROM conversation_members them WHERE them.conversation_id = x.conversation_id AND them.user_id <> p_viewer_id;
END $$;
