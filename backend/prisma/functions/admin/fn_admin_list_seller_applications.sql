-- GET /admin/seller-applications?status=&cursor= (App Flow §16.11, Seller applications): one tab per
-- state, pending oldest first (the longest-waiting first), the others newest first. A row: the
-- applicant, shop, category, region, how old the account is, how many reports are against it, and
-- when they applied. Cursor: the last row's (created_at, application_id).
CREATE OR REPLACE FUNCTION fn_admin_list_seller_applications(
  p_admin_id    uuid,
  p_status      seller_application_status DEFAULT 'PENDING',
  p_cursor_time timestamptz               DEFAULT NULL,
  p_cursor_id   uuid                      DEFAULT NULL,
  p_limit       int                       DEFAULT 20)
RETURNS TABLE (
  application_id uuid, status seller_application_status, shop_name varchar, category shop_category, region varchar,
  created_at timestamptz, reviewed_at timestamptz,
  user_id uuid, username citext, display_name varchar, avatar_key text, user_status user_status,
  account_created_at timestamptz, reports_against int, suspended boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_status seller_application_status := COALESCE(p_status, 'PENDING');
  v_asc    boolean := v_status = 'PENDING';
  v_limit  int := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50) + 1;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);

  RETURN QUERY
  SELECT a.id, a.status, a.shop_name, a.category, a.region, a.created_at, a.reviewed_at,
         u.id, u.username, u.display_name, av.object_key, u.status, u.created_at,
         (SELECT count(*)::int FROM reports r WHERE r.reported_user_id = u.id),
         s.suspended_at IS NOT NULL
  FROM seller_applications a
  JOIN users u ON u.id = a.user_id
  LEFT JOIN sellers s ON s.application_id = a.id
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE a.status = v_status
    AND CASE WHEN v_asc
             THEN (a.created_at, a.id) > (COALESCE(p_cursor_time, '-infinity'), COALESCE(p_cursor_id, '00000000-0000-0000-0000-000000000000'::uuid))
             ELSE (a.created_at, a.id) < (COALESCE(p_cursor_time, 'infinity'), COALESCE(p_cursor_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)) END
  ORDER BY CASE WHEN v_asc THEN a.created_at END ASC, CASE WHEN v_asc THEN a.id END ASC,
           CASE WHEN NOT v_asc THEN a.created_at END DESC, CASE WHEN NOT v_asc THEN a.id END DESC
  LIMIT v_limit;
END $$;
