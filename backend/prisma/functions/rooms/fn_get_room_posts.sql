-- GET /rooms/:id/posts?cursor= (App Flow §16.6 step 2): a room's posts, newest first (the app
-- shows them newest at the bottom), to anyone who may open the room, member or not (BR-UD-03).
-- Each carries its reactions (the counts and the viewer's own), views, media and poll
-- (fn__room_poll: results once voted). The host also sees their own posts still PROCESSING, or
-- FAILED, and the ones an admin hid, with the reason (BR-UD-09). A closed room has none.
-- Cursor: the last row's room_post_id (UUIDv7, so it orders by time).
CREATE OR REPLACE FUNCTION fn_get_room_posts(
  p_viewer_id uuid,
  p_room_id   uuid,
  p_cursor_id uuid DEFAULT NULL,
  p_limit     int  DEFAULT 20)
RETURNS TABLE (
  room_post_id uuid, kind room_post_kind, body varchar, status post_status, created_at timestamptz,
  published_at timestamptz, reaction_count int, reaction_counts jsonb, my_reaction room_reaction,
  view_count int, media jsonb, poll jsonb, hidden_reason varchar)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  r       rooms%ROWTYPE;
  v_host  boolean;
  v_id    uuid := COALESCE(p_cursor_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid);
  v_limit int  := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50) + 1;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  r := fn__assert_room_visible(p_viewer_id, p_room_id);
  IF r.closed_at IS NOT NULL THEN
    RETURN;
  END IF;
  v_host := r.host_id = p_viewer_id;

  RETURN QUERY
  SELECT p.id, p.kind, p.body, p.status, p.created_at, p.published_at, p.reaction_count, p.reaction_counts,
         (SELECT x.reaction FROM room_reactions x WHERE x.room_post_id = p.id AND x.user_id = p_viewer_id),
         p.view_count, fn__room_post_media(p.id),
         CASE WHEN p.kind = 'POLL' THEN fn__room_poll(p_viewer_id, p.id) END,
         CASE WHEN v_host THEN p.hidden_reason END
  FROM room_posts p
  WHERE p.room_id = p_room_id AND p.id < v_id
    AND (p.status = 'PUBLISHED' OR (v_host AND p.status IN ('PROCESSING', 'FAILED', 'HIDDEN')))
  ORDER BY p.id DESC
  LIMIT v_limit;
END $$;
