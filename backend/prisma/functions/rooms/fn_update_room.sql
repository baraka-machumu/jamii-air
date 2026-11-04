-- PATCH /rooms/:id (App Flow §16.6 step 5, Edit room). The host changes only the keys present in
-- p_patch: name, about (null or '' clears), topic, isListed, avatarMediaId (null clears). A
-- replaced photo is deleted from storage. Not on a closed room (JA409 ROOM_CLOSED).
CREATE OR REPLACE FUNCTION fn_update_room(p_viewer_id uuid, p_room_id uuid, p_patch jsonb)
RETURNS TABLE (room_id uuid, avatar_to_process uuid[])
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  r            rooms%ROWTYPE;
  v_name       text;
  v_about      text;
  v_new_avatar uuid;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  r := fn__assert_room_host(p_viewer_id, p_room_id, true);
  PERFORM 1 FROM rooms x WHERE x.id = p_room_id FOR UPDATE;

  v_name  := CASE WHEN p_patch ? 'name' THEN btrim(p_patch->>'name') ELSE r.name::text END;
  v_about := CASE WHEN p_patch ? 'about' THEN NULLIF(btrim(p_patch->>'about'), '') ELSE r.about END;
  IF v_name IS NULL OR length(v_name) NOT BETWEEN 2 AND 60 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'ROOM_NAME_INVALID';
  END IF;
  IF length(v_about) > 300 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'ROOM_ABOUT_TOO_LONG';
  END IF;

  v_new_avatar := r.avatar_media_id;
  IF p_patch ? 'avatarMediaId' THEN
    v_new_avatar := (p_patch->>'avatarMediaId')::uuid;
    IF v_new_avatar IS NOT NULL AND v_new_avatar IS DISTINCT FROM r.avatar_media_id THEN
      PERFORM fn__attach_room_avatar(p_viewer_id, v_new_avatar, p_room_id);
    END IF;
  END IF;

  BEGIN
    UPDATE rooms x SET
      name            = v_name,
      about           = v_about,
      topic           = CASE WHEN p_patch ? 'topic' THEN (p_patch->>'topic')::room_topic ELSE x.topic END,
      is_listed       = CASE WHEN p_patch ? 'isListed' THEN (p_patch->>'isListed')::boolean ELSE x.is_listed END,
      avatar_media_id = v_new_avatar
    WHERE x.id = p_room_id;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'ROOM_NAME_TAKEN';
  END;

  IF r.avatar_media_id IS NOT NULL AND r.avatar_media_id IS DISTINCT FROM v_new_avatar THEN
    PERFORM fn__queue_media_deletion(ARRAY[r.avatar_media_id]);
  END IF;

  RETURN QUERY SELECT p_room_id,
    CASE WHEN v_new_avatar IS NOT NULL AND v_new_avatar IS DISTINCT FROM r.avatar_media_id
         THEN ARRAY[v_new_avatar] ELSE '{}'::uuid[] END;
END $$;
