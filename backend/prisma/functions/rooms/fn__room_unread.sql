-- How many PUBLISHED posts of a room come after a member's read mark (BR-UD-06), counted up to
-- 100 so a long-unread room costs at most that many index rows; the app shows "99+".
CREATE OR REPLACE FUNCTION fn__room_unread(p_room_id uuid, p_read_up_to uuid)
RETURNS int
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  SELECT count(*)::int FROM (
    SELECT 1 FROM room_posts p
    WHERE p.room_id = p_room_id AND p.status = 'PUBLISHED'
      AND p.id > COALESCE(p_read_up_to, '00000000-0000-0000-0000-000000000000'::uuid)
    LIMIT 100) x
$$;
