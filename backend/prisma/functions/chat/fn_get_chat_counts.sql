-- GET /chats/counts (BR-CH-05, Kidili K5.2): the badge on the Chat tab and the Requests filter's
-- count. Chats with unread messages, and requests waiting; nothing across a block.
CREATE OR REPLACE FUNCTION fn_get_chat_counts(p_viewer_id uuid)
RETURNS TABLE (unread_chats int, requests int)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  RETURN QUERY
  SELECT (count(*) FILTER (WHERE me.state = 'ACTIVE' AND me.unread_count > 0))::int,
         (count(*) FILTER (WHERE me.state = 'REQUESTED' AND (me.cleared_at IS NULL OR me.last_message_at > me.cleared_at)))::int
  FROM conversation_members me
  JOIN conversation_members them ON them.conversation_id = me.conversation_id AND them.user_id <> me.user_id
  JOIN users u ON u.id = them.user_id AND u.status = 'ACTIVE'
  WHERE me.user_id = p_viewer_id AND NOT fn__is_blocked_either_way(p_viewer_id, them.user_id);
END $$;
