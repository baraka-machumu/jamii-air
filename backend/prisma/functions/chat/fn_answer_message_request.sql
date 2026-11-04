-- POST /chats/:id/accept · /decline (BR-CH-04, Kidili K5.2). Accept: a request (or one deleted
-- before) moves to the viewer's Chats, and the sender may write again and sees read ticks.
-- Decline ("Delete" in Requests): it leaves Requests and is cleared for the viewer; the sender is
-- not told and still cannot send more. Block is separate (/users/:id/block). Idempotent; members
-- only, else JA404. Returns the other person, for the `request.accepted` event.
CREATE OR REPLACE FUNCTION fn_answer_message_request(p_viewer_id uuid, p_conversation_id uuid, p_accept boolean)
RETURNS TABLE (other_id uuid, state chat_member_state, changed boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_state chat_member_state;
  v_new   chat_member_state;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  SELECT cm.state INTO v_state FROM conversation_members cm
  WHERE cm.conversation_id = p_conversation_id AND cm.user_id = p_viewer_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'CONVERSATION_NOT_FOUND';
  END IF;

  IF p_accept THEN
    v_new := 'ACTIVE';
    UPDATE conversation_members cm SET state = 'ACTIVE'
    WHERE cm.conversation_id = p_conversation_id AND cm.user_id = p_viewer_id;
  ELSIF v_state = 'ACTIVE' THEN
    -- An accepted chat is not a request any more: "Delete chat" is the way to clear it.
    v_new := 'ACTIVE';
  ELSE
    v_new := 'DECLINED';
    UPDATE conversation_members cm SET state = 'DECLINED', cleared_at = now(), unread_count = 0
    WHERE cm.conversation_id = p_conversation_id AND cm.user_id = p_viewer_id;
  END IF;

  RETURN QUERY
  SELECT them.user_id, v_new, v_new IS DISTINCT FROM v_state
  FROM conversation_members them WHERE them.conversation_id = p_conversation_id AND them.user_id <> p_viewer_id;
END $$;
