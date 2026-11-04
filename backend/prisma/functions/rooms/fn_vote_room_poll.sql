-- POST /rooms/posts/:id/vote (BR-UD-05): a member votes once in a poll, for one of its options,
-- and gets the results back (fn__room_poll). A second vote is JA409 ALREADY_VOTED; an option of
-- another poll, or a post that is not a poll, JA400 POLL_OPTION_INVALID.
CREATE OR REPLACE FUNCTION fn_vote_room_poll(p_viewer_id uuid, p_room_post_id uuid, p_option_id uuid)
RETURNS TABLE (poll jsonb)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_rows int;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_room_member(p_viewer_id, p_room_post_id);

  IF NOT EXISTS (SELECT 1 FROM room_poll_options o JOIN room_posts p ON p.id = o.room_post_id AND p.kind = 'POLL'
                 WHERE o.id = p_option_id AND o.room_post_id = p_room_post_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'POLL_OPTION_INVALID';
  END IF;

  INSERT INTO room_poll_votes (room_post_id, user_id, option_id) VALUES (p_room_post_id, p_viewer_id, p_option_id)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'ALREADY_VOTED';
  END IF;

  UPDATE room_posts p SET vote_count = p.vote_count + 1 WHERE p.id = p_room_post_id;
  UPDATE room_poll_options o SET vote_count = o.vote_count + 1 WHERE o.id = p_option_id;

  RETURN QUERY SELECT fn__room_poll(p_viewer_id, p_room_post_id);
END $$;
