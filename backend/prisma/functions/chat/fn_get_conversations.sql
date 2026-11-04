-- GET /chats?filter= (BR-CH-05, Kidili K5.2): the viewer's chats, latest message first, with the
-- other person, the last message and the unread count. ALL = the viewer's Chats (accepted ones);
-- UNREAD = those with unread messages; REQUESTS = first messages from people they do not follow
-- (BR-CH-04). A declined request, a chat deleted for the viewer with nothing new since, and a
-- chat across a block are not listed. The other person's read and delivered marks are only given
-- once they have accepted the chat: a request shows the sender no read state (Q-K8).
-- Keyset on (last_message_at, conversation_id); returns limit + 1 rows.
CREATE OR REPLACE FUNCTION fn_get_conversations(
  p_viewer_id   uuid,
  p_filter      text        DEFAULT 'ALL',
  p_cursor_time timestamptz DEFAULT NULL,
  p_cursor_id   uuid        DEFAULT NULL,
  p_limit       int         DEFAULT 20)
RETURNS TABLE (
  conversation_id uuid, last_message_at timestamptz, my_state chat_member_state, unread_count int, muted boolean,
  other_id uuid, other_username citext, other_display_name varchar, other_avatar_key text,
  last_message_id uuid, last_sender_id uuid, last_kind message_kind, last_body varchar, last_deleted boolean,
  their_read_up_to uuid, their_delivered_up_to uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c record := fn__cursor(p_cursor_time, p_cursor_id, p_limit);
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  RETURN QUERY
  SELECT me.conversation_id, me.last_message_at, me.state, me.unread_count, me.muted,
         u.id, u.username, u.display_name, av.object_key,
         lm.id, lm.sender_id, lm.kind, CASE WHEN lm.deleted_at IS NULL THEN lm.body END, lm.deleted_at IS NOT NULL,
         CASE WHEN them.state = 'ACTIVE' THEN them.read_up_to END,
         CASE WHEN them.state = 'ACTIVE' THEN them.delivered_up_to END
  FROM conversation_members me
  JOIN conversations cv ON cv.id = me.conversation_id
  JOIN conversation_members them ON them.conversation_id = me.conversation_id AND them.user_id <> me.user_id
  JOIN users u ON u.id = them.user_id AND u.status = 'ACTIVE'
  LEFT JOIN messages lm ON lm.id = cv.last_message_id
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE me.user_id = p_viewer_id
    AND CASE upper(COALESCE(p_filter, 'ALL'))
          WHEN 'REQUESTS' THEN me.state = 'REQUESTED'
          WHEN 'UNREAD' THEN me.state = 'ACTIVE' AND me.unread_count > 0
          ELSE me.state = 'ACTIVE'
        END
    AND (me.cleared_at IS NULL OR me.last_message_at > me.cleared_at)
    AND NOT fn__is_blocked_either_way(p_viewer_id, u.id)
    AND (me.last_message_at, me.conversation_id) < (c.cursor_time, c.cursor_id)
  ORDER BY me.last_message_at DESC, me.conversation_id DESC
  LIMIT c.page_limit;
END $$;
