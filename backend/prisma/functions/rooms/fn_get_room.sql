-- GET /rooms/:id (App Flow §16.6 step 2): the room's header and the viewer's place in it — host,
-- member (with mute and unread), or neither (Join room). A closed room comes back with closed =
-- true and no unread; only its host gets the reason (BR-UD-09). JA404 as fn__assert_room_visible.
CREATE OR REPLACE FUNCTION fn_get_room(p_viewer_id uuid, p_room_id uuid)
RETURNS TABLE (
  room_id uuid, name citext, about varchar, topic room_topic, avatar_s_key text, avatar_m_key text,
  is_listed boolean, is_verified boolean, member_count int, post_count int, created_at timestamptz,
  closed boolean, closed_reason varchar,
  host_id uuid, host_username citext, host_display_name varchar, host_avatar_key text, host_is_verified boolean,
  is_host boolean, is_member boolean, muted boolean, unread_count int)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  r rooms%ROWTYPE;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  r := fn__assert_room_visible(p_viewer_id, p_room_id);

  RETURN QUERY
  SELECT r.id, r.name, r.about, r.topic, avs.object_key, avm.object_key,
         r.is_listed, r.is_verified, r.member_count, r.post_count, r.created_at,
         r.closed_at IS NOT NULL, CASE WHEN r.host_id = p_viewer_id THEN r.closed_reason END,
         h.id, h.username, h.display_name, hav.object_key, h.is_verified,
         r.host_id = p_viewer_id, m.user_id IS NOT NULL, COALESCE(m.muted, false),
         CASE WHEN m.user_id IS NULL OR r.closed_at IS NOT NULL THEN 0
              ELSE fn__room_unread(r.id, m.read_up_to) END
  FROM users h
  LEFT JOIN media_variants avs ON avs.media_id = r.avatar_media_id AND avs.variant = 'AVATAR_S'
  LEFT JOIN media_variants avm ON avm.media_id = r.avatar_media_id AND avm.variant = 'AVATAR_M'
  LEFT JOIN media_variants hav ON hav.media_id = h.avatar_media_id AND hav.variant = 'AVATAR_S'
  LEFT JOIN room_members m ON m.room_id = r.id AND m.user_id = p_viewer_id
                          AND m.left_at IS NULL AND m.banned_at IS NULL
  WHERE h.id = r.host_id;
END $$;
