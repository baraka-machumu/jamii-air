-- POST /admin/rooms/:id/verify · /unverify (BR-UD-11, Q-K6): only an admin gives or removes a
-- room's verified mark; nobody can ask for it in the app. Idempotent. Logged in moderation_actions.
CREATE OR REPLACE FUNCTION fn_admin_set_room_verified(p_admin_id uuid, p_room_id uuid, p_verified boolean, p_note text)
RETURNS TABLE (room_id uuid, is_verified boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_host uuid;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  PERFORM fn__require_note(p_note);

  UPDATE rooms x SET is_verified = p_verified WHERE x.id = p_room_id AND x.deleted_at IS NULL
  RETURNING x.host_id INTO v_host;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ROOM_NOT_FOUND';
  END IF;

  INSERT INTO moderation_actions (admin_id, action, target_user_id, target_room_id, note)
  VALUES (p_admin_id, CASE WHEN p_verified THEN 'VERIFY_ROOM' ELSE 'UNVERIFY_ROOM' END::moderation_action_type,
          v_host, p_room_id, btrim(p_note));

  RETURN QUERY SELECT p_room_id, p_verified;
END $$;
