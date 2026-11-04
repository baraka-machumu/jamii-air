-- GET /rooms/:id/members?banned= (App Flow §16.6 step 5, Members): the host's list of the room's
-- members, newest first, or (p_banned) of the people they banned. Only the host (JA403
-- NOT_ROOM_HOST). Cursor: the last row's (since, user_id).
CREATE OR REPLACE FUNCTION fn_get_room_members(
  p_viewer_id   uuid,
  p_room_id     uuid,
  p_banned      boolean     DEFAULT false,
  p_cursor_time timestamptz DEFAULT NULL,
  p_cursor_id   uuid        DEFAULT NULL,
  p_limit       int         DEFAULT 20)
RETURNS TABLE (
  user_id uuid, username citext, display_name varchar, avatar_key text, is_verified boolean,
  is_host boolean, since timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c record := fn__cursor(p_cursor_time, p_cursor_id, p_limit);
  r rooms%ROWTYPE;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  r := fn__assert_room_host(p_viewer_id, p_room_id, false);

  RETURN QUERY
  SELECT u.id, u.username, u.display_name, av.object_key, u.is_verified, u.id = r.host_id,
         CASE WHEN COALESCE(p_banned, false) THEN m.banned_at ELSE m.joined_at END AS since
  FROM room_members m
  JOIN users u ON u.id = m.user_id AND u.status = 'ACTIVE'
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE m.room_id = p_room_id
    AND CASE WHEN COALESCE(p_banned, false) THEN m.banned_at IS NOT NULL
             ELSE m.left_at IS NULL AND m.banned_at IS NULL END
    AND (CASE WHEN COALESCE(p_banned, false) THEN m.banned_at ELSE m.joined_at END, u.id) < (c.cursor_time, c.cursor_id)
  ORDER BY since DESC, u.id DESC
  LIMIT c.page_limit;
END $$;
