-- POST /chats/:id/read (BR-CH-03, Kidili K5.2): the viewer has read the chat up to a message (the
-- newest when NULL). Read implies delivered. The unread count becomes what is left after it.
-- Returns the other person and the new mark, for the `message.read` event — which the API sends
-- only when the viewer has accepted the chat (a request shows no read state, BR-CH-04).
-- Members only, else JA404. Never moves a mark backwards.
CREATE OR REPLACE FUNCTION fn_mark_conversation_read(p_viewer_id uuid, p_conversation_id uuid, p_up_to uuid DEFAULT NULL)
RETURNS TABLE (other_id uuid, read_up_to uuid, my_state chat_member_state, changed boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_up_to uuid;
  v_old   uuid;
  v_state chat_member_state;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  SELECT cm.read_up_to, cm.state INTO v_old, v_state FROM conversation_members cm
  WHERE cm.conversation_id = p_conversation_id AND cm.user_id = p_viewer_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'CONVERSATION_NOT_FOUND';
  END IF;

  -- Only up to a message that is in this chat; the newest by default.
  SELECT x.id INTO v_up_to FROM messages x
  WHERE x.conversation_id = p_conversation_id AND (p_up_to IS NULL OR x.id <= p_up_to)
  ORDER BY x.id DESC LIMIT 1;
  v_up_to := GREATEST(v_up_to, v_old);

  UPDATE conversation_members cm
  SET read_up_to = v_up_to,
      delivered_up_to = GREATEST(cm.delivered_up_to, v_up_to),
      unread_count = (SELECT count(*)::int FROM messages x
                      WHERE x.conversation_id = p_conversation_id AND x.sender_id <> p_viewer_id
                        AND x.deleted_at IS NULL AND (v_up_to IS NULL OR x.id > v_up_to))
  WHERE cm.conversation_id = p_conversation_id AND cm.user_id = p_viewer_id;

  RETURN QUERY
  SELECT them.user_id, v_up_to, v_state, v_up_to IS DISTINCT FROM v_old
  FROM conversation_members them WHERE them.conversation_id = p_conversation_id AND them.user_id <> p_viewer_id;
END $$;
