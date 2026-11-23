-- Kidili K6 (tracker P2.11): Activity and pushes learn about orders. fn_get_notifications and
-- fn_get_push_payload return the order's id and number (and, for the push, its total) and the shop's
-- name, for the order notification types added in k_orders_enums and AGENT_INVITED (design §12).
-- New columns change both functions' result types: drop the old versions first (the grants block
-- below puts EXECUTE back).
DROP FUNCTION fn_get_notifications(uuid, timestamptz, uuid, int);
DROP FUNCTION fn_get_push_payload(uuid);

-- @function notifications/fn_get_notifications.sql
-- GET /notifications (BR-NT-02, Activity screen). Newest first, keyset paging. Hides actors who
-- are not ACTIVE or blocked either way. A notification whose post or comment was since deleted
-- or hidden stays in the list with target_available = false (the app shows "no longer available")
-- and without thumbnail or excerpt. FOLLOW_REQUEST and FOLLOW_ACCEPTED (BR-PR-07) are about a
-- person, like FOLLOW, so always available; a request that was accepted, declined or cancelled
-- took its notification with it. actor_follow_requested: the viewer has asked to follow the actor.
-- Order notifications (design §12) carry the order's id, number and the shop's name and are always
-- available (the order outlives a deleted product); AGENT_INVITED carries the inviting shop's name.
CREATE OR REPLACE FUNCTION fn_get_notifications(
  p_viewer_id   uuid,
  p_cursor_time timestamptz DEFAULT NULL,
  p_cursor_id   uuid        DEFAULT NULL,
  p_limit       int         DEFAULT 20)
RETURNS TABLE (
  notification_id uuid, type notification_type, created_at timestamptz, read_at timestamptz,
  actor_id uuid, actor_username citext, actor_display_name varchar, actor_avatar_key text,
  actor_followed_by_me boolean,
  post_id uuid, post_thumb_key text, comment_id uuid, comment_excerpt text, target_available boolean,
  actor_follow_requested boolean, order_id uuid, order_number bigint, shop_name varchar)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c record := fn__cursor(p_cursor_time, p_cursor_id, p_limit);
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  RETURN QUERY
  SELECT n.id, n.type, n.created_at, n.read_at,
         a.id, a.username, a.display_name, av.object_key,
         EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = p_viewer_id AND f.following_id = a.id),
         n.post_id,
         CASE WHEN t.available THEN tv.object_key END,
         n.comment_id,
         CASE WHEN t.available THEN left(k.body, 100) END,
         t.available,
         EXISTS (SELECT 1 FROM follow_requests r WHERE r.requester_id = p_viewer_id AND r.target_id = a.id),
         n.order_id, o.number, s.shop_name
  FROM notifications n
  JOIN users a ON a.id = n.actor_id AND a.status = 'ACTIVE'
  LEFT JOIN media_variants av ON av.media_id = a.avatar_media_id AND av.variant = 'AVATAR_S'
  LEFT JOIN posts p ON p.id = n.post_id
  LEFT JOIN comments k ON k.id = n.comment_id
  LEFT JOIN post_media pm ON pm.post_id = n.post_id AND pm.position = 0
  LEFT JOIN media_variants tv ON tv.media_id = pm.media_id AND tv.variant = 'THUMB'
  LEFT JOIN orders o ON o.id = n.order_id
  LEFT JOIN sellers s ON s.user_id = CASE WHEN n.type = 'AGENT_INVITED' THEN n.actor_id ELSE o.seller_id END
  CROSS JOIN LATERAL (
    SELECT CASE n.type
             WHEN 'FOLLOW'          THEN true
             WHEN 'FOLLOW_REQUEST'  THEN true
             WHEN 'FOLLOW_ACCEPTED' THEN true
             WHEN 'AGENT_INVITED'   THEN true
             WHEN 'LIKE'    THEN p.status = 'PUBLISHED'
             ELSE CASE WHEN n.order_id IS NOT NULL THEN true
                       ELSE p.status = 'PUBLISHED' AND k.deleted_at IS NULL AND k.hidden_at IS NULL END
           END AS available
  ) t
  WHERE n.recipient_id = p_viewer_id
    AND (n.created_at, n.id) < (c.cursor_time, c.cursor_id)
    AND NOT EXISTS (SELECT 1 FROM blocks b
                    WHERE (b.blocker_id = p_viewer_id AND b.blocked_id = n.actor_id)
                       OR (b.blocker_id = n.actor_id AND b.blocked_id = p_viewer_id))
  ORDER BY n.created_at DESC, n.id DESC
  LIMIT c.page_limit;
END $$;
-- @end-function

-- @function notifications/fn_get_push_payload.sql
-- Push worker (BR-NT-03, NT-03): one row per device of the recipient, with what the localised
-- text needs. No rows — nothing to send — when the notification was already pushed or read, is
-- older than 24 hours, the recipient or actor is not ACTIVE, they block each other, or the post /
-- comment is no longer available. Order notifications (design §12) carry the order's number and
-- total and the shop's name; AGENT_INVITED carries the inviting shop's name.
CREATE OR REPLACE FUNCTION fn_get_push_payload(p_notification_id uuid)
RETURNS TABLE (
  recipient_id uuid, recipient_locale varchar, type notification_type, actor_username citext,
  post_id uuid, comment_id uuid,
  installation_id varchar, expo_push_token varchar, platform platform, device_locale varchar,
  order_id uuid, order_number bigint, order_total_tzs bigint, shop_name varchar)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  RETURN QUERY
  SELECT r.id, r.locale, n.type, a.username, n.post_id, n.comment_id,
         d.installation_id, d.expo_push_token, d.platform, d.locale,
         n.order_id, o.number, o.total_tzs, s.shop_name
  FROM notifications n
  JOIN users r ON r.id = n.recipient_id AND r.status = 'ACTIVE'
  JOIN users a ON a.id = n.actor_id AND a.status = 'ACTIVE'
  JOIN device_push_tokens d ON d.user_id = n.recipient_id
  LEFT JOIN posts p ON p.id = n.post_id
  LEFT JOIN comments k ON k.id = n.comment_id
  LEFT JOIN orders o ON o.id = n.order_id
  LEFT JOIN sellers s ON s.user_id = CASE WHEN n.type = 'AGENT_INVITED' THEN n.actor_id ELSE o.seller_id END
  WHERE n.id = p_notification_id
    AND n.pushed_at IS NULL
    AND n.read_at IS NULL
    AND n.created_at > now() - INTERVAL '24 hours'
    AND (n.post_id IS NULL OR p.status = 'PUBLISHED')
    AND (n.comment_id IS NULL OR (k.deleted_at IS NULL AND k.hidden_at IS NULL))
    AND NOT fn__is_blocked_either_way(n.recipient_id, n.actor_id)
  ORDER BY d.installation_id;
END $$;
-- @end-function

-- @grants (prisma/grants.sql)
-- Runtime-role grants (Schema §9, TRD SP-05 / SR-01). Idempotent: appended to every
-- migration that adds functions. Table column grants live in the migration that adds the table.

-- Only jamii_app (and the owner) may use the schema.
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO jamii_app;

-- New functions are not executable by PUBLIC. Extension functions (citext, pg_trgm) keep
-- their PUBLIC grant: jamii_app's simple reads need the citext operators.
ALTER DEFAULT PRIVILEGES FOR ROLE jamii_owner IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- fn_*: EXECUTE for jamii_app. fn__* (internal helpers): nobody but the owner.
DO $$
DECLARE
  f record;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure AS sig, p.proname
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname LIKE 'fn\_%'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f.sig);
    IF f.proname LIKE 'fn\_\_%' THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM jamii_app', f.sig);
    ELSE
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO jamii_app', f.sig);
    END IF;
  END LOOP;
END $$;
-- @end-grants
