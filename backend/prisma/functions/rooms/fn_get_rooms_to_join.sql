-- GET /rooms/discover?topic=&q= (BR-UD-03, BR-UD-07, App Flow §16.6 step 1 "Rooms to join"):
-- listed, open rooms the viewer has not joined, most members first, optionally of one topic and
-- with a name containing p_query. Never a room the viewer may not open (fn__assert_room_visible's
-- rule). Cursor: the last row's (member_count, room_id).
CREATE OR REPLACE FUNCTION fn_get_rooms_to_join(
  p_viewer_id    uuid,
  p_topic        room_topic DEFAULT NULL,
  p_query        text       DEFAULT NULL,
  p_cursor_count int        DEFAULT NULL,
  p_cursor_id    uuid       DEFAULT NULL,
  p_limit        int        DEFAULT 20)
RETURNS TABLE (
  room_id uuid, name citext, about varchar, topic room_topic, avatar_s_key text, is_verified boolean,
  member_count int, last_post_at timestamptz,
  host_id uuid, host_username citext, host_display_name varchar)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_count int  := COALESCE(p_cursor_count, 2147483647);
  v_id    uuid := COALESCE(p_cursor_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid);
  v_limit int  := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50) + 1;
  v_query text := NULLIF(btrim(p_query), '');
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  RETURN QUERY
  SELECT r.id, r.name, r.about, r.topic, av.object_key, r.is_verified, r.member_count, r.last_post_at,
         h.id, h.username, h.display_name
  FROM rooms r
  JOIN users h ON h.id = r.host_id AND h.status = 'ACTIVE'
  LEFT JOIN media_variants av ON av.media_id = r.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE r.is_listed AND r.closed_at IS NULL AND r.deleted_at IS NULL
    AND (p_topic IS NULL OR r.topic = p_topic)
    AND (v_query IS NULL OR strpos(lower(r.name::text), lower(v_query)) > 0)
    AND (r.member_count, r.id) < (v_count, v_id)
    AND NOT EXISTS (SELECT 1 FROM room_members m WHERE m.room_id = r.id AND m.user_id = p_viewer_id
                      AND ((m.left_at IS NULL) OR m.banned_at IS NOT NULL))
    AND NOT fn__is_blocked_either_way(p_viewer_id, r.host_id)
  ORDER BY r.member_count DESC, r.id DESC
  LIMIT v_limit;
END $$;
