-- Daily 03:30 (BR-AC-08, Schema §11): erases accounts that have been PENDING_DELETION for over
-- 30 days. First fixes the counters the account still contributes to other users and posts
-- (follows, likes, visible comments, video views, room members, reactions and votes), queues every
-- object under users/{id}/ for deletion, then deletes the user row; everything that belongs to the
-- user goes with it (foreign keys).
CREATE OR REPLACE FUNCTION fn_maint_purge_deleted_accounts(p_batch int DEFAULT 50)
RETURNS TABLE (processed int)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_ids uuid[];
BEGIN
  SELECT array_agg(s.id) INTO v_ids FROM (
    SELECT u.id FROM users u
    WHERE u.status = 'PENDING_DELETION' AND u.deletion_requested_at < now() - INTERVAL '30 days'
    ORDER BY u.deletion_requested_at
    LIMIT GREATEST(p_batch, 1)
    FOR UPDATE SKIP LOCKED
  ) s;

  IF v_ids IS NULL THEN
    RETURN QUERY SELECT 0; RETURN;
  END IF;

  -- Posts first, then users: the lock order every procedure uses (no deadlocks).
  -- Other people's posts lose the deleted users' likes, visible comments and views.
  UPDATE posts p SET like_count = p.like_count - d.n
  FROM (SELECT l.post_id AS id, count(*)::int AS n FROM likes l JOIN posts x ON x.id = l.post_id
        WHERE l.user_id = ANY (v_ids) AND NOT (x.author_id = ANY (v_ids))
        GROUP BY l.post_id) d
  WHERE p.id = d.id;
  UPDATE posts p SET comment_count = p.comment_count - d.n
  FROM (SELECT k.post_id AS id, count(*)::int AS n FROM comments k JOIN posts x ON x.id = k.post_id
        WHERE k.author_id = ANY (v_ids) AND NOT (x.author_id = ANY (v_ids))
          AND k.deleted_at IS NULL AND k.hidden_at IS NULL
        GROUP BY k.post_id) d
  WHERE p.id = d.id;
  UPDATE posts p SET view_count = p.view_count - d.n
  FROM (SELECT v.post_id AS id, count(*)::int AS n FROM post_views v JOIN posts x ON x.id = v.post_id
        WHERE v.viewer_id = ANY (v_ids) AND NOT (x.author_id = ANY (v_ids))
        GROUP BY v.post_id) d
  WHERE p.id = d.id;

  -- Other people's stories lose their views and likes (BR-ST-06).
  UPDATE stories s SET view_count = s.view_count - d.n, like_count = s.like_count - d.liked
  FROM (SELECT v.story_id AS id, count(*)::int AS n, count(v.liked_at)::int AS liked
        FROM story_views v JOIN stories x ON x.id = v.story_id
        WHERE v.viewer_id = ANY (v_ids) AND NOT (x.author_id = ANY (v_ids))
        GROUP BY v.story_id) d
  WHERE s.id = d.id;

  -- Other people's rooms lose the deleted users as members, and their posts the deleted users'
  -- reactions and poll votes (BR-UD-04/05). Their own rooms go with them (cascade).
  UPDATE rooms r SET member_count = r.member_count - d.n
  FROM (SELECT m.room_id AS id, count(*)::int AS n FROM room_members m JOIN rooms x ON x.id = m.room_id
        WHERE m.user_id = ANY (v_ids) AND NOT (x.host_id = ANY (v_ids))
          AND m.left_at IS NULL AND m.banned_at IS NULL
        GROUP BY m.room_id) d
  WHERE r.id = d.id;
  UPDATE room_posts p SET reaction_count = p.reaction_count - d.n, reaction_counts = d.counts
  FROM (SELECT a.id, a.n,
               COALESCE((SELECT jsonb_object_agg(g.reaction, g.k) FROM (
                 SELECT x.reaction, count(*)::int AS k FROM room_reactions x
                 WHERE x.room_post_id = a.id AND NOT (x.user_id = ANY (v_ids))
                 GROUP BY x.reaction) g), '{}'::jsonb) AS counts
        FROM (SELECT x.room_post_id AS id, count(*)::int AS n FROM room_reactions x JOIN room_posts y ON y.id = x.room_post_id
              WHERE x.user_id = ANY (v_ids) AND NOT (y.author_id = ANY (v_ids))
              GROUP BY x.room_post_id) a) d
  WHERE p.id = d.id;
  UPDATE room_poll_options o SET vote_count = o.vote_count - d.n
  FROM (SELECT v.option_id AS id, count(*)::int AS n FROM room_poll_votes v JOIN room_posts y ON y.id = v.room_post_id
        WHERE v.user_id = ANY (v_ids) AND NOT (y.author_id = ANY (v_ids))
        GROUP BY v.option_id) d
  WHERE o.id = d.id;
  UPDATE room_posts p SET vote_count = p.vote_count - d.n
  FROM (SELECT v.room_post_id AS id, count(*)::int AS n FROM room_poll_votes v JOIN room_posts y ON y.id = v.room_post_id
        WHERE v.user_id = ANY (v_ids) AND NOT (y.author_id = ANY (v_ids))
        GROUP BY v.room_post_id) d
  WHERE p.id = d.id;

  -- Their chats go with them (the conversation cascades); the other person's photos in those
  -- chats are queued for deletion too, since nothing will show them again (BR-CH-09).
  PERFORM fn__queue_media_deletion(ARRAY(
    SELECT x.media_id FROM messages x JOIN conversations c ON c.id = x.conversation_id
    WHERE x.media_id IS NOT NULL AND NOT (x.sender_id = ANY (v_ids))
      AND (c.user_a = ANY (v_ids) OR c.user_b = ANY (v_ids))));

  -- People the deleted users followed lose a follower; their followers follow one fewer.
  UPDATE users u SET follower_count = u.follower_count - d.n
  FROM (SELECT f.following_id AS id, count(*)::int AS n FROM follows f
        WHERE f.follower_id = ANY (v_ids) AND NOT (f.following_id = ANY (v_ids))
        GROUP BY f.following_id) d
  WHERE u.id = d.id;
  UPDATE users u SET following_count = u.following_count - d.n
  FROM (SELECT f.follower_id AS id, count(*)::int AS n FROM follows f
        WHERE f.following_id = ANY (v_ids) AND NOT (f.follower_id = ANY (v_ids))
        GROUP BY f.follower_id) d
  WHERE u.id = d.id;

  INSERT INTO pending_object_deletions (object_key, is_prefix)
  SELECT 'users/' || id || '/', true FROM unnest(v_ids) AS id;

  DELETE FROM users u WHERE u.id = ANY (v_ids);

  RETURN QUERY SELECT cardinality(v_ids);
END $$;
