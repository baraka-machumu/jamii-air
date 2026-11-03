-- GET /stories (BR-ST-04, Kidili K3.2): the Stories tab. One row per person with a live story the
-- viewer may see: the viewer first (also while their newest story is still processing, for the
-- spinner ring, App Flow §16.3 step 7), then the people they follow — unseen first, newest first,
-- seen after. "Live" = PUBLISHED and expires_at in the future; rules as fn__assert_story_visible.
-- The app also uses the authors listed here to put rings on avatars in the feed. At most 100 rows.
CREATE OR REPLACE FUNCTION fn_get_story_tray(p_viewer_id uuid)
RETURNS TABLE (
  author_id uuid, author_username citext, author_display_name varchar, author_avatar_key text,
  is_me boolean, story_count int, unseen_count int, latest_at timestamptz, processing boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  RETURN QUERY
  WITH authors AS (
    SELECT p_viewer_id AS id
    UNION
    SELECT f.following_id FROM follows f WHERE f.follower_id = p_viewer_id
  ), live AS (
    SELECT s.author_id, count(*)::int AS n,
           count(*) FILTER (WHERE NOT EXISTS (
             SELECT 1 FROM story_views v WHERE v.story_id = s.id AND v.viewer_id = p_viewer_id))::int AS unseen,
           max(s.published_at) AS latest
    FROM stories s JOIN authors a ON a.id = s.author_id
    WHERE s.status = 'PUBLISHED' AND s.expires_at > now()
    GROUP BY s.author_id
  ), mine_processing AS (
    SELECT EXISTS (SELECT 1 FROM stories s WHERE s.author_id = p_viewer_id AND s.status = 'PROCESSING'
                     AND s.created_at > now() - INTERVAL '1 day') AS busy
  )
  SELECT u.id, u.username, u.display_name, av.object_key,
         u.id = p_viewer_id,
         COALESCE(l.n, 0),
         -- Your own stories are never "unseen": the ring on yours only says you have one.
         CASE WHEN u.id = p_viewer_id THEN 0 ELSE COALESCE(l.unseen, 0) END,
         l.latest,
         u.id = p_viewer_id AND mp.busy
  FROM users u
  CROSS JOIN mine_processing mp
  LEFT JOIN live l ON l.author_id = u.id
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE u.status = 'ACTIVE'
    AND ((u.id = p_viewer_id AND (l.n IS NOT NULL OR mp.busy))
         OR (u.id <> p_viewer_id AND l.n IS NOT NULL
             AND fn__can_see_content(p_viewer_id, u.id)
             AND NOT fn__is_blocked_either_way(p_viewer_id, u.id)))
  ORDER BY u.id = p_viewer_id DESC, COALESCE(l.unseen, 0) > 0 AND u.id <> p_viewer_id DESC, l.latest DESC NULLS LAST, u.id
  LIMIT 100;
END $$;
