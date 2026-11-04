-- POST /rooms/:id/members/:userId/remove · /ban · /unban (BR-UD-10): the host removes a member
-- (they may rejoin), bans one (removed, and the room is gone for them, fn__assert_room_visible),
-- or lifts a ban (they may join again). The host is not a target (JA422 CANNOT_REMOVE_HOST);
-- someone who never joined is JA404 MEMBER_NOT_FOUND. Idempotent; member_count follows.
CREATE OR REPLACE FUNCTION fn_set_room_member(p_viewer_id uuid, p_room_id uuid, p_user_id uuid, p_action text)
RETURNS TABLE (user_id uuid, is_member boolean, banned boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  m room_members%ROWTYPE;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_room_host(p_viewer_id, p_room_id, false);
  IF p_action NOT IN ('REMOVE', 'BAN', 'UNBAN') THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'INVALID_ACTION';
  END IF;
  IF p_user_id = p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA422', MESSAGE = 'CANNOT_REMOVE_HOST';
  END IF;

  SELECT * INTO m FROM room_members x WHERE x.room_id = p_room_id AND x.user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'MEMBER_NOT_FOUND';
  END IF;

  IF p_action IN ('REMOVE', 'BAN') AND m.left_at IS NULL THEN
    UPDATE rooms r SET member_count = r.member_count - 1 WHERE r.id = p_room_id;
  END IF;
  UPDATE room_members x SET
    left_at   = CASE WHEN p_action = 'UNBAN' THEN x.left_at ELSE COALESCE(x.left_at, now()) END,
    banned_at = CASE p_action WHEN 'BAN' THEN COALESCE(x.banned_at, now()) WHEN 'UNBAN' THEN NULL ELSE x.banned_at END
  WHERE x.room_id = p_room_id AND x.user_id = p_user_id;

  RETURN QUERY SELECT x.user_id, x.left_at IS NULL, x.banned_at IS NOT NULL
  FROM room_members x WHERE x.room_id = p_room_id AND x.user_id = p_user_id;
END $$;
