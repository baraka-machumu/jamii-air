-- GET /admin/rooms?q=&state=&cursor= (App Flow §16.11, Udaku rooms): every room, newest first,
-- with its host, members and open reports (on the room or any of its posts). p_query matches the
-- name or the host's username; p_state OPEN, CLOSED or DELETED (null = all). Admins see unlisted,
-- closed and deleted rooms. Cursor: the last row's (created_at, room_id).
CREATE OR REPLACE FUNCTION fn_admin_list_rooms(
  p_admin_id    uuid,
  p_query       text        DEFAULT NULL,
  p_state       text        DEFAULT NULL,
  p_cursor_time timestamptz DEFAULT NULL,
  p_cursor_id   uuid        DEFAULT NULL,
  p_limit       int         DEFAULT 20)
RETURNS TABLE (
  room_id uuid, name citext, topic room_topic, avatar_key text, is_listed boolean, is_verified boolean,
  member_count int, post_count int, closed_at timestamptz, deleted_at timestamptz, created_at timestamptz,
  host_id uuid, host_username citext, open_reports int)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c       record := fn__cursor(p_cursor_time, p_cursor_id, p_limit);
  v_query text   := lower(NULLIF(btrim(p_query), ''));
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);

  RETURN QUERY
  SELECT r.id, r.name, r.topic, av.object_key, r.is_listed, r.is_verified, r.member_count, r.post_count,
         r.closed_at, r.deleted_at, r.created_at, h.id, h.username,
         (SELECT count(*)::int FROM reports o
          LEFT JOIN room_posts op ON op.id = o.target_room_post_id
          WHERE o.status IN ('OPEN', 'REVIEWING') AND (o.target_room_id = r.id OR op.room_id = r.id))
  FROM rooms r
  JOIN users h ON h.id = r.host_id
  LEFT JOIN media_variants av ON av.media_id = r.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE (v_query IS NULL OR strpos(lower(r.name::text), v_query) > 0 OR strpos(lower(h.username::text), v_query) > 0)
    AND (p_state IS NULL
         OR (p_state = 'OPEN' AND r.closed_at IS NULL AND r.deleted_at IS NULL)
         OR (p_state = 'CLOSED' AND r.closed_at IS NOT NULL AND r.deleted_at IS NULL)
         OR (p_state = 'DELETED' AND r.deleted_at IS NOT NULL))
    AND (r.created_at, r.id) < (c.cursor_time, c.cursor_id)
  ORDER BY r.created_at DESC, r.id DESC
  LIMIT c.page_limit;
END $$;
