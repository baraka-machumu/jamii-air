-- GET /me/shop/agents (BR-SH-17, App Flow §16.9 step 5): the seller's agents and invitations, active
-- first, then invited, then declined; removed ones are left out. Each with how many deliveries they
-- have open for this shop.
CREATE OR REPLACE FUNCTION fn_get_shop_agents(p_viewer_id uuid)
RETURNS TABLE (
  user_id uuid, username citext, display_name varchar, avatar_key text, status agent_status,
  invited_at timestamptz, answered_at timestamptz, open_deliveries int)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_selling(p_viewer_id, false);
  RETURN QUERY
  SELECT u.id, u.username, u.display_name, av.object_key, a.status, a.invited_at, a.answered_at,
         (SELECT count(*)::int FROM deliveries d JOIN orders o ON o.id = d.order_id
          WHERE o.seller_id = p_viewer_id AND d.agent_id = u.id AND d.status IN ('ASSIGNED', 'COLLECTED', 'ON_THE_WAY'))
  FROM shop_agents a
  JOIN users u ON u.id = a.user_id
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE a.seller_id = p_viewer_id AND a.status <> 'REMOVED'
  ORDER BY CASE a.status WHEN 'ACTIVE' THEN 0 WHEN 'INVITED' THEN 1 ELSE 2 END, a.invited_at DESC, u.id;
END $$;
