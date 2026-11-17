-- GET /admin/reports/:id (App Flow §15.4): the report, a preview of the target (including hidden
-- or deleted content), other reports on the same target and the reported user's moderation
-- history. Opening an OPEN report moves it to REVIEWING. A story's preview carries its media, kept
-- while the report is open even after the story has ended (fn_maint_expire_stories; BR-ST-08).
-- A message comes with only the 10 messages before it in that chat, oldest first: the admin sees
-- what was reported and its context, never the whole conversation (BR-CH-08, BR-CH-09). A room
-- or a room post comes with what the room page needs to judge it (BR-UD-09, Kidili K4.2); a product
-- with its photos, price, options and shop (BR-SH-15, Kidili K6b).
CREATE OR REPLACE FUNCTION fn_admin_get_report(p_admin_id uuid, p_report_id uuid)
RETURNS TABLE (
  report_id uuid, status report_status, target_type report_target_type, reason report_reason,
  details varchar, created_at timestamptz, resolved_at timestamptz, resolved_by_name varchar,
  reporter_id uuid, reporter_username citext,
  reported_user_id uuid, reported_username citext, reported_display_name varchar,
  reported_user_status user_status, reported_avatar_key text,
  target jsonb, other_reports jsonb, user_history jsonb)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);

  UPDATE reports r SET status = 'REVIEWING' WHERE r.id = p_report_id AND r.status = 'OPEN';
  IF NOT EXISTS (SELECT 1 FROM reports r WHERE r.id = p_report_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'REPORT_NOT_FOUND';
  END IF;

  RETURN QUERY
  SELECT r.id, r.status, r.target_type, r.reason, r.details, r.created_at, r.resolved_at, adm.display_name,
         rep.id, rep.username,
         ru.id, ru.username, ru.display_name, ru.status, av.object_key,
         CASE r.target_type
           WHEN 'POST' THEN (
             SELECT jsonb_build_object('postId', p.id, 'status', p.status, 'caption', p.caption,
                      'createdAt', p.created_at, 'hiddenAt', p.hidden_at, 'deletedAt', p.deleted_at,
                      'feedKey', fv.object_key, 'thumbKey', tv.object_key)
             FROM posts p
             LEFT JOIN post_media pm ON pm.post_id = p.id AND pm.position = 0
             LEFT JOIN media_variants fv ON fv.media_id = pm.media_id AND fv.variant = 'FEED'
             LEFT JOIN media_variants tv ON tv.media_id = pm.media_id AND tv.variant = 'THUMB'
             WHERE p.id = r.target_post_id)
           WHEN 'COMMENT' THEN (
             SELECT jsonb_build_object('commentId', k.id, 'postId', k.post_id, 'body', k.body,
                      'createdAt', k.created_at, 'hiddenAt', k.hidden_at, 'deletedAt', k.deleted_at)
             FROM comments k WHERE k.id = r.target_comment_id)
           WHEN 'STORY' THEN (
             SELECT jsonb_build_object('storyId', s.id, 'status', s.status, 'text', s.text, 'kind', ma.kind,
                      'createdAt', s.created_at, 'expiresAt', s.expires_at, 'hiddenAt', s.hidden_at,
                      'deletedAt', s.deleted_at, 'feedKey', COALESCE(fv.object_key, pv.object_key),
                      'thumbKey', tv.object_key, 'videoKey', vv.object_key)
             FROM stories s
             JOIN media_assets ma ON ma.id = s.media_id
             LEFT JOIN media_variants fv ON fv.media_id = s.media_id AND fv.variant = 'FEED'
             LEFT JOIN media_variants pv ON pv.media_id = s.media_id AND pv.variant = 'POSTER'
             LEFT JOIN media_variants tv ON tv.media_id = s.media_id AND tv.variant = 'THUMB'
             LEFT JOIN media_variants vv ON vv.media_id = s.media_id AND vv.variant = 'VIDEO_720'
             WHERE s.id = r.target_story_id)
           WHEN 'MESSAGE' THEN (
             SELECT jsonb_build_object('messageId', x.id, 'conversationId', x.conversation_id, 'kind', x.kind,
                      'body', x.body, 'createdAt', x.created_at, 'deletedAt', x.deleted_at,
                      'feedKey', fv.object_key,
                      'context', COALESCE((
                        SELECT jsonb_agg(jsonb_build_object('messageId', c.id, 'senderUsername', cu.username,
                                 'kind', c.kind, 'body', c.body, 'createdAt', c.created_at,
                                 'deleted', c.deleted_at IS NOT NULL) ORDER BY c.id)
                        FROM (SELECT * FROM messages p WHERE p.conversation_id = x.conversation_id AND p.id < x.id
                              ORDER BY p.id DESC LIMIT 10) c
                        JOIN users cu ON cu.id = c.sender_id), '[]'::jsonb))
             FROM messages x
             LEFT JOIN media_variants fv ON fv.media_id = x.media_id AND fv.variant = 'FEED'
             WHERE x.id = r.target_message_id)
           WHEN 'ROOM' THEN (
             SELECT jsonb_build_object('roomId', x.id, 'name', x.name, 'about', x.about, 'topic', x.topic,
                      'memberCount', x.member_count, 'postCount', x.post_count, 'isListed', x.is_listed,
                      'closedAt', x.closed_at, 'closedReason', x.closed_reason, 'deletedAt', x.deleted_at,
                      'createdAt', x.created_at, 'avatarKey', rav.object_key)
             FROM rooms x
             LEFT JOIN media_variants rav ON rav.media_id = x.avatar_media_id AND rav.variant = 'AVATAR_M'
             WHERE x.id = r.target_room_id)
           WHEN 'ROOM_POST' THEN (
             SELECT jsonb_build_object('roomPostId', x.id, 'roomId', x.room_id, 'roomName', xr.name, 'kind', x.kind,
                      'body', x.body, 'status', x.status, 'createdAt', x.created_at, 'hiddenAt', x.hidden_at,
                      'hiddenReason', x.hidden_reason, 'deletedAt', x.deleted_at,
                      'media', COALESCE(fn__room_post_media(x.id), '[]'::jsonb),
                      'poll', fn__room_poll(NULL, x.id, true))
             FROM room_posts x JOIN rooms xr ON xr.id = x.room_id
             WHERE x.id = r.target_room_post_id)
           WHEN 'PRODUCT' THEN (
             SELECT jsonb_build_object('productId', x.id, 'name', x.name, 'category', x.category,
                      'description', x.description, 'priceTzs', x.price_tzs, 'status', x.status,
                      'createdAt', x.created_at, 'hiddenAt', x.hidden_at, 'hiddenReason', x.hidden_reason,
                      'deletedAt', x.deleted_at, 'shopName', xs.shop_name,
                      'media', COALESCE(fn__product_media(x.id, false), '[]'::jsonb),
                      'options', fn__product_options(x.id))
             FROM products x JOIN sellers xs ON xs.user_id = x.seller_id
             WHERE x.id = r.target_product_id)
           ELSE jsonb_build_object('userId', ru.id, 'bio', ru.bio, 'postCount', ru.post_count)
         END,
         COALESCE((
           SELECT jsonb_agg(jsonb_build_object('reportId', o.id, 'status', o.status, 'reason', o.reason,
                    'reporterUsername', ou.username, 'createdAt', o.created_at) ORDER BY o.created_at DESC)
           FROM reports o JOIN users ou ON ou.id = o.reporter_id
           WHERE o.id <> r.id AND o.target_type = r.target_type
             AND COALESCE(o.target_post_id, o.target_comment_id, o.target_story_id, o.target_message_id, o.target_room_id,
                          o.target_room_post_id, o.target_product_id, o.reported_user_id)
               = COALESCE(r.target_post_id, r.target_comment_id, r.target_story_id, r.target_message_id, r.target_room_id,
                          r.target_room_post_id, r.target_product_id, r.reported_user_id)), '[]'::jsonb),
         COALESCE((
           SELECT jsonb_agg(hist.item ORDER BY hist.created_at DESC) FROM (
             SELECT m.created_at, jsonb_build_object('action', m.action, 'note', m.note, 'adminName', ma.display_name,
                      'createdAt', m.created_at) AS item
             FROM moderation_actions m JOIN admin_users ma ON ma.id = m.admin_id
             WHERE m.target_user_id = r.reported_user_id
             ORDER BY m.created_at DESC LIMIT 20) hist), '[]'::jsonb)
  FROM reports r
  JOIN users rep ON rep.id = r.reporter_id
  JOIN users ru ON ru.id = r.reported_user_id
  LEFT JOIN admin_users adm ON adm.id = r.resolved_by_id
  LEFT JOIN media_variants av ON av.media_id = ru.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE r.id = p_report_id;
END $$;
