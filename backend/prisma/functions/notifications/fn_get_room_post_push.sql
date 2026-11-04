-- Push worker, Udaku (BR-UD-06, App Flow §16.6 step 7; Kidili K4.2): one row per device of the
-- members to tell about a new room post, with what the push text needs. A member is told at most
-- once per room per 10 minutes — this call claims them (last_pushed_at), so a retry or a second
-- post inside the window sends nothing more; the rest shows as the room's unread count. Nobody
-- for a post that is not PUBLISHED, older than an hour, in a closed or deleted room or one whose
-- host is not ACTIVE; never the host, a member who left, was banned, muted the room, has read
-- the post already, is not ACTIVE, or is on either side of a block with the host.
CREATE OR REPLACE FUNCTION fn_get_room_post_push(p_room_post_id uuid)
RETURNS TABLE (
  room_id uuid, room_name citext, kind room_post_kind, body varchar,
  recipient_id uuid, recipient_locale varchar, expo_push_token varchar, device_locale varchar)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  p room_posts%ROWTYPE;
  r rooms%ROWTYPE;
BEGIN
  SELECT * INTO p FROM room_posts x
  WHERE x.id = p_room_post_id AND x.status = 'PUBLISHED' AND x.published_at > now() - INTERVAL '1 hour';
  IF NOT FOUND THEN
    RETURN;
  END IF;
  SELECT x.* INTO r FROM rooms x JOIN users h ON h.id = x.host_id AND h.status = 'ACTIVE'
  WHERE x.id = p.room_id AND x.closed_at IS NULL AND x.deleted_at IS NULL;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH claimed AS (
    UPDATE room_members m SET last_pushed_at = now()
    FROM users u
    WHERE m.room_id = r.id AND u.id = m.user_id AND u.status = 'ACTIVE' AND m.user_id <> r.host_id
      AND m.left_at IS NULL AND m.banned_at IS NULL AND NOT m.muted
      AND (m.read_up_to IS NULL OR m.read_up_to < p.id)
      AND (m.last_pushed_at IS NULL OR m.last_pushed_at < now() - INTERVAL '10 minutes')
      AND NOT fn__is_blocked_either_way(m.user_id, r.host_id)
    RETURNING m.user_id, u.locale
  )
  SELECT r.id, r.name, p.kind, left(p.body, 140)::varchar, c.user_id, c.locale, d.expo_push_token, d.locale
  FROM claimed c
  JOIN device_push_tokens d ON d.user_id = c.user_id
  ORDER BY c.user_id, d.installation_id;
END $$;
