-- POST /rooms (BR-UD-01, D-18, Kidili K4.2). Anyone ACTIVE starts a room: a name (2–60, unique
-- among their rooms), what it is about (≤ 300), a topic, whether it shows in Rooms to join, and
-- optionally a photo (an AVATAR upload). The host is its first member. At most 20 rooms per host
-- (JA422 ROOM_LIMIT). avatar_to_process: the API enqueues it after commit.
CREATE OR REPLACE FUNCTION fn_create_room(
  p_viewer_id       uuid,
  p_name            text,
  p_about           text,
  p_topic           room_topic,
  p_is_listed       boolean,
  p_avatar_media_id uuid)
RETURNS TABLE (room_id uuid, avatar_to_process uuid[])
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c_max_rooms constant int := 20;
  v_name    text := btrim(p_name);
  v_about   text := NULLIF(btrim(p_about), '');
  v_room_id uuid;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  -- One host's rooms are created one at a time, so the limit holds.
  PERFORM 1 FROM users u WHERE u.id = p_viewer_id FOR UPDATE;

  IF v_name IS NULL OR length(v_name) NOT BETWEEN 2 AND 60 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'ROOM_NAME_INVALID';
  END IF;
  IF length(v_about) > 300 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'ROOM_ABOUT_TOO_LONG';
  END IF;
  IF (SELECT count(*) FROM rooms r WHERE r.host_id = p_viewer_id AND r.deleted_at IS NULL) >= c_max_rooms THEN
    RAISE EXCEPTION USING ERRCODE = 'JA422', MESSAGE = 'ROOM_LIMIT';
  END IF;
  IF p_avatar_media_id IS NOT NULL THEN
    PERFORM fn__attach_room_avatar(p_viewer_id, p_avatar_media_id, NULL);
  END IF;

  BEGIN
    INSERT INTO rooms (host_id, name, about, topic, is_listed, avatar_media_id, member_count)
    VALUES (p_viewer_id, v_name, v_about, p_topic, COALESCE(p_is_listed, true), p_avatar_media_id, 1)
    RETURNING id INTO v_room_id;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'ROOM_NAME_TAKEN';
  END;
  INSERT INTO room_members (room_id, user_id) VALUES (v_room_id, p_viewer_id);

  RETURN QUERY SELECT v_room_id,
    CASE WHEN p_avatar_media_id IS NULL THEN '{}'::uuid[] ELSE ARRAY[p_avatar_media_id] END;
END $$;
