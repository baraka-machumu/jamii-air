-- GET /rooms/counts (BR-UD-06): for the dot on the Udaku tab, how many of the viewer's open,
-- unmuted rooms have posts they have not seen. Same visibility as fn_get_my_rooms.
CREATE OR REPLACE FUNCTION fn_get_udaku_counts(p_viewer_id uuid)
RETURNS TABLE (unread_rooms int)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  RETURN QUERY
  SELECT count(*)::int
  FROM room_members m
  JOIN rooms r ON r.id = m.room_id AND r.deleted_at IS NULL AND r.closed_at IS NULL
  JOIN users h ON h.id = r.host_id AND h.status = 'ACTIVE'
  WHERE m.user_id = p_viewer_id AND m.left_at IS NULL AND m.banned_at IS NULL AND NOT m.muted
    AND EXISTS (SELECT 1 FROM room_posts p
                WHERE p.room_id = r.id AND p.status = 'PUBLISHED'
                  AND p.id > COALESCE(m.read_up_to, '00000000-0000-0000-0000-000000000000'::uuid))
    AND NOT fn__is_blocked_either_way(p_viewer_id, r.host_id);
END $$;
