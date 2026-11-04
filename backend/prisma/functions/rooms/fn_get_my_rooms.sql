-- GET /rooms/mine (BR-UD-07, App Flow §16.6 step 1 "Your rooms"): the rooms the viewer hosts or
-- has joined, latest post first (a room without posts by when it was joined), each with its
-- latest post's preview and the unread count (BR-UD-06). Rooms the viewer may no longer open
-- (deleted, host not ACTIVE, a block) are left out; closed ones stay, marked, with no unread.
-- Cursor: the last row's (sort_at, room_id).
CREATE OR REPLACE FUNCTION fn_get_my_rooms(
  p_viewer_id   uuid,
  p_cursor_time timestamptz DEFAULT NULL,
  p_cursor_id   uuid        DEFAULT NULL,
  p_limit       int         DEFAULT 20)
RETURNS TABLE (
  room_id uuid, name citext, avatar_s_key text, is_verified boolean, member_count int,
  is_host boolean, muted boolean, closed boolean,
  last_post_kind room_post_kind, last_post_preview text, last_post_at timestamptz,
  unread_count int, sort_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c record := fn__cursor(p_cursor_time, p_cursor_id, p_limit);
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  RETURN QUERY
  SELECT r.id, r.name, av.object_key, r.is_verified, r.member_count,
         r.host_id = p_viewer_id, m.muted, r.closed_at IS NOT NULL,
         lp.kind, left(lp.body, 140), r.last_post_at,
         CASE WHEN r.closed_at IS NOT NULL THEN 0 ELSE fn__room_unread(r.id, m.read_up_to) END,
         COALESCE(r.last_post_at, m.joined_at) AS sort_at
  FROM room_members m
  JOIN rooms r ON r.id = m.room_id AND r.deleted_at IS NULL
  JOIN users h ON h.id = r.host_id AND h.status = 'ACTIVE'
  LEFT JOIN room_posts lp ON lp.id = r.last_post_id AND lp.status = 'PUBLISHED'
  LEFT JOIN media_variants av ON av.media_id = r.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE m.user_id = p_viewer_id AND m.left_at IS NULL AND m.banned_at IS NULL
    AND NOT fn__is_blocked_either_way(p_viewer_id, r.host_id)
    AND (COALESCE(r.last_post_at, m.joined_at), r.id) < (c.cursor_time, c.cursor_id)
  ORDER BY COALESCE(r.last_post_at, m.joined_at) DESC, r.id DESC
  LIMIT c.page_limit;
END $$;
