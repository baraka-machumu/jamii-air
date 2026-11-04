-- Push worker, chat (BR-CH-02, Kidili K5.3): one row per device of the message's recipient, with
-- what the push text needs. Nothing to send when the message is deleted or already read (the
-- push waits a few seconds, so a message read in the open app sends none), older than an hour,
-- the chat is muted or the request was deleted, either person is not ACTIVE, or they block each
-- other. A message request says so instead of showing its text (BR-CH-04).
CREATE OR REPLACE FUNCTION fn_get_message_push(p_message_id uuid)
RETURNS TABLE (
  conversation_id uuid, sender_username citext, kind message_kind, body varchar, is_request boolean,
  recipient_locale varchar, expo_push_token varchar, device_locale varchar)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  RETURN QUERY
  SELECT x.conversation_id, s.username, x.kind, left(x.body, 140)::varchar, cm.state = 'REQUESTED',
         r.locale, d.expo_push_token, d.locale
  FROM messages x
  JOIN users s ON s.id = x.sender_id AND s.status = 'ACTIVE'
  JOIN conversation_members cm ON cm.conversation_id = x.conversation_id AND cm.user_id <> x.sender_id
  JOIN users r ON r.id = cm.user_id AND r.status = 'ACTIVE'
  JOIN device_push_tokens d ON d.user_id = r.id
  WHERE x.id = p_message_id
    AND x.deleted_at IS NULL
    AND x.created_at > now() - INTERVAL '1 hour'
    AND (cm.read_up_to IS NULL OR cm.read_up_to < x.id)
    AND NOT cm.muted AND cm.state <> 'DECLINED'
    AND NOT fn__is_blocked_either_way(x.sender_id, r.id)
  ORDER BY d.installation_id;
END $$;
