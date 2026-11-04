-- PUT / DELETE /rooms/posts/:id/reaction (BR-UD-04, Q-K7): a member reacts with one of the six
-- reactions, changes it, or (p_reaction null) removes it — one per member per post. The post row
-- is locked first, so concurrent changes to its counts queue up rather than race. Not a member:
-- JA403 NOT_A_MEMBER (fn__assert_room_member).
CREATE OR REPLACE FUNCTION fn_set_room_reaction(p_viewer_id uuid, p_room_post_id uuid, p_reaction room_reaction)
RETURNS TABLE (my_reaction room_reaction, reaction_count int, reaction_counts jsonb)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_old room_reaction;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_room_member(p_viewer_id, p_room_post_id);
  PERFORM 1 FROM room_posts p WHERE p.id = p_room_post_id FOR UPDATE;

  SELECT x.reaction INTO v_old FROM room_reactions x WHERE x.room_post_id = p_room_post_id AND x.user_id = p_viewer_id;

  IF v_old IS NOT DISTINCT FROM p_reaction THEN
    NULL;
  ELSIF p_reaction IS NULL THEN
    DELETE FROM room_reactions x WHERE x.room_post_id = p_room_post_id AND x.user_id = p_viewer_id;
    UPDATE room_posts p SET reaction_count = p.reaction_count - 1,
           reaction_counts = fn__bump_reaction(p.reaction_counts, v_old, -1)
    WHERE p.id = p_room_post_id;
  ELSIF v_old IS NULL THEN
    INSERT INTO room_reactions (room_post_id, user_id, reaction) VALUES (p_room_post_id, p_viewer_id, p_reaction);
    UPDATE room_posts p SET reaction_count = p.reaction_count + 1,
           reaction_counts = fn__bump_reaction(p.reaction_counts, p_reaction, 1)
    WHERE p.id = p_room_post_id;
  ELSE
    UPDATE room_reactions x SET reaction = p_reaction, created_at = now()
    WHERE x.room_post_id = p_room_post_id AND x.user_id = p_viewer_id;
    UPDATE room_posts p
    SET reaction_counts = fn__bump_reaction(fn__bump_reaction(p.reaction_counts, v_old, -1), p_reaction, 1)
    WHERE p.id = p_room_post_id;
  END IF;

  RETURN QUERY SELECT p_reaction, p.reaction_count, p.reaction_counts FROM room_posts p WHERE p.id = p_room_post_id;
END $$;
