-- A poll as the app shows it (BR-UD-05): options in order, the viewer's vote, and the results —
-- counts and the total only once the viewer has voted, or to the host, or always with
-- p_all_results (an admin). Null for any other kind.
CREATE OR REPLACE FUNCTION fn__room_poll(p_viewer_id uuid, p_room_post_id uuid, p_all_results boolean DEFAULT false)
RETURNS jsonb
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  WITH ctx AS (
    SELECT p.id, p.vote_count,
           (SELECT v.option_id FROM room_poll_votes v WHERE v.room_post_id = p.id AND v.user_id = p_viewer_id) AS mine,
           p_all_results OR p.author_id IS NOT DISTINCT FROM p_viewer_id AS is_author
    FROM room_posts p WHERE p.id = p_room_post_id AND p.kind = 'POLL'
  )
  SELECT jsonb_build_object(
           'myOptionId', c.mine,
           'voteCount', CASE WHEN c.mine IS NOT NULL OR c.is_author THEN c.vote_count END,
           'options', (SELECT jsonb_agg(jsonb_build_object(
                                'id', o.id, 'label', o.label,
                                'voteCount', CASE WHEN c.mine IS NOT NULL OR c.is_author THEN o.vote_count END)
                              ORDER BY o.position)
                       FROM room_poll_options o WHERE o.room_post_id = c.id))
  FROM ctx c
$$;
