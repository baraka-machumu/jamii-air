-- GET /chats/with/:userId and GET /chats/:id (BR-CH-01, 04, 08; Kidili K5.2): the head of a chat
-- — the other person, both sides' state, mute, the other side's read and delivered marks (only
-- once they have accepted), and whether the viewer can send now. Pass either the other person
-- (p_other_id: a chat that does not exist yet comes back with conversation_id NULL, so a profile's
-- Message button opens an empty chat) or the conversation (p_conversation_id; not a member: JA404).
-- can_send is false across a block, and after the viewer's one message while a request waits.
CREATE OR REPLACE FUNCTION fn_get_conversation_with(p_viewer_id uuid, p_other_id uuid, p_conversation_id uuid DEFAULT NULL)
RETURNS TABLE (
  conversation_id uuid, other_id uuid, other_username citext, other_display_name varchar, other_avatar_key text,
  my_state chat_member_state, their_state chat_member_state, muted boolean, unread_count int,
  their_read_up_to uuid, their_delivered_up_to uuid, can_send boolean, blocked boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_other uuid := p_other_id;
  v_conv  uuid := p_conversation_id;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  IF v_conv IS NOT NULL THEN
    SELECT them.user_id INTO v_other FROM conversation_members me
    JOIN conversation_members them ON them.conversation_id = me.conversation_id AND them.user_id <> me.user_id
    WHERE me.conversation_id = v_conv AND me.user_id = p_viewer_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'CONVERSATION_NOT_FOUND';
    END IF;
  ELSE
    IF v_other = p_viewer_id THEN
      RAISE EXCEPTION USING ERRCODE = 'JA422', MESSAGE = 'CANNOT_MESSAGE_SELF';
    END IF;
    SELECT c.id INTO v_conv FROM conversations c
    WHERE c.user_a = LEAST(p_viewer_id, v_other) AND c.user_b = GREATEST(p_viewer_id, v_other);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM users u WHERE u.id = v_other AND u.status = 'ACTIVE')
     OR EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = v_other AND b.blocked_id = p_viewer_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'USER_NOT_FOUND';
  END IF;

  RETURN QUERY
  SELECT v_conv, u.id, u.username, u.display_name, av.object_key,
         COALESCE(me.state, 'ACTIVE'), COALESCE(them.state, 'ACTIVE'), COALESCE(me.muted, false), COALESCE(me.unread_count, 0),
         CASE WHEN them.state = 'ACTIVE' THEN them.read_up_to END,
         CASE WHEN them.state = 'ACTIVE' THEN them.delivered_up_to END,
         NOT fn__is_blocked_either_way(p_viewer_id, v_other)
           AND (them.state IS NULL OR them.state = 'ACTIVE'
                OR NOT EXISTS (SELECT 1 FROM messages x WHERE x.conversation_id = v_conv AND x.sender_id = p_viewer_id)),
         fn__is_blocked_either_way(p_viewer_id, v_other)
  FROM users u
  LEFT JOIN conversation_members me ON me.conversation_id = v_conv AND me.user_id = p_viewer_id
  LEFT JOIN conversation_members them ON them.conversation_id = v_conv AND them.user_id = v_other
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE u.id = v_other;
END $$;
