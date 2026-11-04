-- A member's action on a room post (react, vote; BR-UD-04/05): the post is PUBLISHED in an open
-- room the viewer may open (JA404 ROOM_POST_NOT_FOUND otherwise), and the viewer is a member
-- (JA403 NOT_A_MEMBER). Returns the post's room id.
CREATE OR REPLACE FUNCTION fn__assert_room_member(p_viewer_id uuid, p_room_post_id uuid)
RETURNS uuid
LANGUAGE plpgsql STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_room_id uuid;
  r         rooms%ROWTYPE;
BEGIN
  SELECT p.room_id INTO v_room_id FROM room_posts p WHERE p.id = p_room_post_id AND p.status = 'PUBLISHED';
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ROOM_POST_NOT_FOUND';
  END IF;
  BEGIN
    r := fn__assert_room_visible(p_viewer_id, v_room_id);
  EXCEPTION WHEN SQLSTATE 'JA404' THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ROOM_POST_NOT_FOUND';
  END;
  IF r.closed_at IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ROOM_POST_NOT_FOUND';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM room_members m WHERE m.room_id = v_room_id AND m.user_id = p_viewer_id
                   AND m.left_at IS NULL AND m.banned_at IS NULL) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA403', MESSAGE = 'NOT_A_MEMBER';
  END IF;
  RETURN v_room_id;
END $$;
