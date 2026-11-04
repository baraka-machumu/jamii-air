-- GET /admin/rooms/:id (App Flow §16.11, Udaku rooms): a room with its host, its latest 50 posts
-- in any state (hidden and deleted ones too, with media and poll results), the open reports on
-- it or its posts, and the moderation actions taken on it or its posts, newest first.
CREATE OR REPLACE FUNCTION fn_admin_get_room(p_admin_id uuid, p_room_id uuid)
RETURNS TABLE (
  room_id uuid, name citext, about varchar, topic room_topic, avatar_key text, is_listed boolean,
  is_verified boolean, member_count int, post_count int, closed_at timestamptz, closed_reason varchar,
  deleted_at timestamptz, created_at timestamptz,
  host_id uuid, host_username citext, host_display_name varchar, host_status user_status, host_is_verified boolean,
  posts jsonb, open_reports jsonb, moderation_history jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  IF NOT EXISTS (SELECT 1 FROM rooms r WHERE r.id = p_room_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ROOM_NOT_FOUND';
  END IF;

  RETURN QUERY
  SELECT r.id, r.name, r.about, r.topic, av.object_key, r.is_listed, r.is_verified, r.member_count,
         r.post_count, r.closed_at, r.closed_reason, r.deleted_at, r.created_at,
         h.id, h.username, h.display_name, h.status, h.is_verified,
         COALESCE((
           SELECT jsonb_agg(x.item ORDER BY x.id DESC) FROM (
             SELECT p.id, jsonb_build_object('roomPostId', p.id, 'kind', p.kind, 'body', p.body, 'status', p.status,
                      'reactionCount', p.reaction_count, 'viewCount', p.view_count, 'createdAt', p.created_at,
                      'hiddenAt', p.hidden_at, 'hiddenReason', p.hidden_reason, 'deletedAt', p.deleted_at,
                      'media', COALESCE(fn__room_post_media(p.id), '[]'::jsonb),
                      'poll', fn__room_poll(NULL, p.id, true)) AS item
             FROM room_posts p WHERE p.room_id = r.id
             ORDER BY p.id DESC LIMIT 50) x), '[]'::jsonb),
         COALESCE((
           SELECT jsonb_agg(jsonb_build_object('reportId', o.id, 'targetType', o.target_type, 'reason', o.reason,
                    'roomPostId', o.target_room_post_id, 'reporterUsername', ou.username, 'createdAt', o.created_at)
                    ORDER BY o.created_at)
           FROM reports o
           JOIN users ou ON ou.id = o.reporter_id
           LEFT JOIN room_posts op ON op.id = o.target_room_post_id
           WHERE o.status IN ('OPEN', 'REVIEWING') AND (o.target_room_id = r.id OR op.room_id = r.id)), '[]'::jsonb),
         COALESCE((
           SELECT jsonb_agg(x.item ORDER BY x.created_at DESC) FROM (
             SELECT m.created_at, jsonb_build_object('action', m.action, 'note', m.note, 'adminName', a.display_name,
                      'roomPostId', m.target_room_post_id, 'createdAt', m.created_at) AS item
             FROM moderation_actions m
             JOIN admin_users a ON a.id = m.admin_id
             LEFT JOIN room_posts mp ON mp.id = m.target_room_post_id
             WHERE m.target_room_id = r.id OR mp.room_id = r.id
             ORDER BY m.created_at DESC LIMIT 30) x), '[]'::jsonb)
  FROM rooms r
  JOIN users h ON h.id = r.host_id
  LEFT JOIN media_variants av ON av.media_id = r.avatar_media_id AND av.variant = 'AVATAR_M'
  WHERE r.id = p_room_id;
END $$;
