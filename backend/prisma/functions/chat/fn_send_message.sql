-- POST /chats/messages (BR-CH-01, 04, 06, 10; BR-ST-07; Kidili K5.2). Sends one message to a
-- person, starting the conversation on the first one. The procedure is the source of truth; the
-- API publishes `message.new` and queues the push after it commits (TRD §19.2).
--
-- Requests (BR-CH-04, Q-K8): a first message to someone who does not follow the sender puts the
-- chat in the recipient's Requests (REQUESTED); until they accept, the sender may not send a
-- second one (JA403 MESSAGE_REQUEST_PENDING). Replying from Requests accepts it. Someone who
-- deleted the request (DECLINED) gets nothing more until they write back themselves.
--
-- Kinds: TEXT (body); PHOTO (an upload with purpose MESSAGE, processed like a post's photo but
-- private); POST (a post both may see, BR-CH-06); STORY_REPLY (body + a live story of the
-- recipient's, BR-ST-07). A block either way is JA403 BLOCKED; yourself, JA422.
--
-- client_id (BR-CH-10): a resend with the same client id returns the first message (replayed).
CREATE OR REPLACE FUNCTION fn_send_message(
  p_sender_id    uuid,
  p_recipient_id uuid,
  p_client_id    text,
  p_kind         message_kind,
  p_body         text,
  p_media_id     uuid,
  p_post_id      uuid,
  p_story_id     uuid)
RETURNS TABLE (
  message_id uuid, conversation_id uuid, created_at timestamptz, replayed boolean,
  recipient_state chat_member_state, recipient_muted boolean, media_to_process uuid[])
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_body     text := NULLIF(btrim(p_body), '');
  v_conv     uuid;
  v_id       uuid;
  v_created  boolean := false;
  v_mine     chat_member_state;
  v_theirs   chat_member_state;
  m          media_assets%ROWTYPE;
  v_story_author uuid;
BEGIN
  PERFORM fn__assert_active_user(p_sender_id);

  -- A resend of the same message: the first answer, nothing to process again.
  SELECT x.id, x.conversation_id INTO v_id, v_conv FROM messages x
  WHERE x.sender_id = p_sender_id AND x.client_id = p_client_id;
  IF FOUND THEN
    RETURN QUERY
    SELECT v_id, v_conv, x.created_at, true, cm.state, cm.muted, '{}'::uuid[]
    FROM messages x JOIN conversation_members cm ON cm.conversation_id = v_conv AND cm.user_id = p_recipient_id
    WHERE x.id = v_id;
    RETURN;
  END IF;

  IF p_recipient_id = p_sender_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA422', MESSAGE = 'CANNOT_MESSAGE_SELF';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM users u WHERE u.id = p_recipient_id AND u.status = 'ACTIVE') THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'USER_NOT_FOUND';
  END IF;
  IF fn__is_blocked_either_way(p_sender_id, p_recipient_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA403', MESSAGE = 'BLOCKED';
  END IF;

  -- What the kind carries.
  IF length(v_body) > 2000 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'MESSAGE_TOO_LONG';
  END IF;
  IF p_kind IN ('TEXT', 'STORY_REPLY') AND v_body IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'MESSAGE_EMPTY';
  END IF;
  IF p_kind = 'PHOTO' THEN
    SELECT * INTO m FROM media_assets a WHERE a.id = p_media_id FOR UPDATE;
    IF NOT FOUND OR m.owner_id <> p_sender_id THEN
      RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'MEDIA_NOT_FOUND';
    END IF;
    IF m.purpose <> 'MESSAGE' OR m.status <> 'PENDING_UPLOAD' OR EXISTS (SELECT 1 FROM messages x WHERE x.media_id = p_media_id) THEN
      RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'MEDIA_NOT_ATTACHABLE';
    END IF;
  ELSIF p_kind = 'POST' THEN
    PERFORM fn__assert_post_visible(p_sender_id, p_post_id);
  ELSIF p_kind = 'STORY_REPLY' THEN
    v_story_author := fn__assert_story_visible(p_sender_id, p_story_id);
    IF v_story_author <> p_recipient_id THEN
      RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'STORY_NOT_FOUND';
    END IF;
  END IF;

  -- The pair's conversation, made on the first message.
  INSERT INTO conversations (user_a, user_b, started_by)
  VALUES (LEAST(p_sender_id, p_recipient_id), GREATEST(p_sender_id, p_recipient_id), p_sender_id)
  ON CONFLICT (user_a, user_b) DO NOTHING
  RETURNING id INTO v_conv;
  IF v_conv IS NOT NULL THEN
    v_created := true;
    INSERT INTO conversation_members (conversation_id, user_id, state) VALUES
      (v_conv, p_sender_id, 'ACTIVE'),
      (v_conv, p_recipient_id, CASE WHEN EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = p_recipient_id AND f.following_id = p_sender_id)
                                    THEN 'ACTIVE' ELSE 'REQUESTED' END::chat_member_state);
  ELSE
    SELECT c.id INTO v_conv FROM conversations c
    WHERE c.user_a = LEAST(p_sender_id, p_recipient_id) AND c.user_b = GREATEST(p_sender_id, p_recipient_id);
  END IF;

  SELECT cm.state INTO v_mine FROM conversation_members cm WHERE cm.conversation_id = v_conv AND cm.user_id = p_sender_id FOR UPDATE;
  SELECT cm.state INTO v_theirs FROM conversation_members cm WHERE cm.conversation_id = v_conv AND cm.user_id = p_recipient_id FOR UPDATE;

  -- Writing back from Requests (or after deleting the request) accepts it.
  IF v_mine <> 'ACTIVE' THEN
    UPDATE conversation_members cm SET state = 'ACTIVE' WHERE cm.conversation_id = v_conv AND cm.user_id = p_sender_id;
  END IF;
  -- Not accepted yet: one message only (Q-K8).
  IF NOT v_created AND v_theirs <> 'ACTIVE'
     AND EXISTS (SELECT 1 FROM messages x WHERE x.conversation_id = v_conv AND x.sender_id = p_sender_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA403', MESSAGE = 'MESSAGE_REQUEST_PENDING';
  END IF;

  INSERT INTO messages (conversation_id, sender_id, client_id, kind, body, media_id, ref_post_id, ref_story_id)
  VALUES (v_conv, p_sender_id, p_client_id, p_kind, v_body,
          CASE WHEN p_kind = 'PHOTO' THEN p_media_id END,
          CASE WHEN p_kind = 'POST' THEN p_post_id END,
          CASE WHEN p_kind = 'STORY_REPLY' THEN p_story_id END)
  RETURNING id INTO v_id;

  IF p_kind = 'PHOTO' THEN
    UPDATE media_assets a SET status = 'UPLOADED', uploaded_at = now() WHERE a.id = p_media_id;
  END IF;

  UPDATE conversations c SET last_message_id = v_id, last_message_at = now() WHERE c.id = v_conv;
  -- Both sides move up the list; the sender has read their own message.
  UPDATE conversation_members cm SET last_message_at = now(),
         read_up_to = CASE WHEN cm.user_id = p_sender_id THEN v_id ELSE cm.read_up_to END,
         delivered_up_to = CASE WHEN cm.user_id = p_sender_id THEN v_id ELSE cm.delivered_up_to END,
         unread_count = CASE WHEN cm.user_id = p_sender_id THEN 0 ELSE cm.unread_count + 1 END
  WHERE cm.conversation_id = v_conv;

  RETURN QUERY
  SELECT v_id, v_conv, x.created_at, false, cm.state, cm.muted,
         CASE WHEN p_kind = 'PHOTO' THEN ARRAY[p_media_id] ELSE '{}'::uuid[] END
  FROM messages x JOIN conversation_members cm ON cm.conversation_id = v_conv AND cm.user_id = p_recipient_id
  WHERE x.id = v_id;
END $$;
