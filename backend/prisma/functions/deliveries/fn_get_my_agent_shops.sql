-- GET /me/agent-invites (BR-SH-17, App Flow §16.9 step 6): the shops that invited the viewer to
-- deliver, or that they deliver for — invitations first. A suspended shop is still listed (open
-- deliveries continue).
CREATE OR REPLACE FUNCTION fn_get_my_agent_shops(p_viewer_id uuid)
RETURNS TABLE (
  seller_id uuid, shop_name varchar, username citext, avatar_key text, status agent_status,
  invited_at timestamptz, answered_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  RETURN QUERY
  SELECT s.user_id, s.shop_name, u.username, av.object_key, a.status, a.invited_at, a.answered_at
  FROM shop_agents a
  JOIN sellers s ON s.user_id = a.seller_id
  JOIN users u ON u.id = a.seller_id AND u.status = 'ACTIVE'
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE a.user_id = p_viewer_id AND a.status IN ('INVITED', 'ACTIVE')
  ORDER BY CASE a.status WHEN 'INVITED' THEN 0 ELSE 1 END, a.invited_at DESC, s.user_id;
END $$;
