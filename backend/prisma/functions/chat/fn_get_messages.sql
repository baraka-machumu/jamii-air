-- GET /chats/:id/messages (BR-CH-01, 03, 06, 07; Kidili K5.2): a chat's messages, newest first,
-- older pages by the last id (message ids are UUIDv7, so they sort by time). Members only, else
-- JA404. Nothing from before the viewer deleted the chat for themselves. A message deleted for
-- everyone stays as "deleted", without its body or photo. A photo comes with its variant keys
-- (private: the API presigns them); a shared post or a replied-to story with a small preview and
-- whether the viewer can still open it.
CREATE OR REPLACE FUNCTION fn_get_messages(
  p_viewer_id       uuid,
  p_conversation_id uuid,
  p_before_id       uuid DEFAULT NULL,
  p_limit           int  DEFAULT 30)
RETURNS TABLE (
  message_id uuid, sender_id uuid, client_id varchar, kind message_kind, body varchar, created_at timestamptz,
  deleted boolean, media jsonb, ref_post jsonb, ref_story jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_cleared timestamptz;
  v_limit   int := LEAST(GREATEST(COALESCE(p_limit, 30), 1), 50) + 1;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  SELECT cm.cleared_at INTO v_cleared FROM conversation_members cm
  WHERE cm.conversation_id = p_conversation_id AND cm.user_id = p_viewer_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'CONVERSATION_NOT_FOUND';
  END IF;

  RETURN QUERY
  SELECT x.id, x.sender_id, x.client_id, x.kind, CASE WHEN x.deleted_at IS NULL THEN x.body END, x.created_at,
         x.deleted_at IS NOT NULL,
         CASE WHEN x.kind = 'PHOTO' AND x.deleted_at IS NULL THEN jsonb_build_object(
           'id', ma.id, 'status', ma.status, 'blurhash', ma.blurhash,
           'feedKey', fv.object_key, 'thumbKey', tv.object_key, 'width', fv.width, 'height', fv.height) END,
         CASE WHEN x.kind = 'POST' AND x.deleted_at IS NULL THEN jsonb_build_object(
           'postId', x.ref_post_id,
           'available', p.status = 'PUBLISHED' AND pu.status = 'ACTIVE'
                        AND NOT fn__is_blocked_either_way(p_viewer_id, p.author_id) AND fn__can_see_content(p_viewer_id, p.author_id),
           'caption', left(p.caption, 140), 'authorUsername', pu.username, 'thumbKey', ptv.object_key) END,
         CASE WHEN x.kind = 'STORY_REPLY' AND x.deleted_at IS NULL THEN jsonb_build_object(
           'storyId', x.ref_story_id,
           'available', s.status = 'PUBLISHED' AND s.expires_at > now(),
           'thumbKey', stv.object_key) END
  FROM messages x
  LEFT JOIN media_assets ma ON ma.id = x.media_id
  LEFT JOIN media_variants fv ON fv.media_id = x.media_id AND fv.variant = 'FEED'
  LEFT JOIN media_variants tv ON tv.media_id = x.media_id AND tv.variant = 'THUMB'
  LEFT JOIN posts p ON p.id = x.ref_post_id
  LEFT JOIN users pu ON pu.id = p.author_id
  LEFT JOIN post_media ppm ON ppm.post_id = p.id AND ppm.position = 0
  LEFT JOIN media_variants ptv ON ptv.media_id = ppm.media_id AND ptv.variant = 'THUMB'
  LEFT JOIN stories s ON s.id = x.ref_story_id
  LEFT JOIN media_variants stv ON stv.media_id = s.media_id AND stv.variant = 'THUMB'
  WHERE x.conversation_id = p_conversation_id
    AND (v_cleared IS NULL OR x.created_at > v_cleared)
    AND x.id < COALESCE(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)
  ORDER BY x.id DESC
  LIMIT v_limit;
END $$;
