-- The viewer's phone has the latest messages (BR-CH-03, Kidili K5.2): called when the app connects
-- to the live gateway and when it receives a message. Every chat whose last message is not yet
-- marked delivered for the viewer moves up to it. Returns, per chat that changed, the sender to
-- tell (`message.delivered`) — only for chats the viewer has accepted (BR-CH-04: no state on a
-- request). Never moves a mark backwards.
CREATE OR REPLACE FUNCTION fn_mark_messages_delivered(p_viewer_id uuid)
RETURNS TABLE (conversation_id uuid, other_id uuid, delivered_up_to uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  RETURN QUERY
  WITH moved AS (
    UPDATE conversation_members cm SET delivered_up_to = cv.last_message_id
    FROM conversations cv
    WHERE cm.user_id = p_viewer_id AND cv.id = cm.conversation_id AND cv.last_message_id IS NOT NULL
      AND (cm.delivered_up_to IS NULL OR cm.delivered_up_to < cv.last_message_id)
    RETURNING cm.conversation_id, cm.delivered_up_to, cm.state
  )
  SELECT mv.conversation_id, them.user_id, mv.delivered_up_to
  FROM moved mv
  JOIN conversation_members them ON them.conversation_id = mv.conversation_id AND them.user_id <> p_viewer_id
  WHERE mv.state = 'ACTIVE';
END $$;
