-- GET /admin/seller-applications/:id (App Flow §16.11, the detail panel): the shop, the payout
-- network and number, the name on the ID and the NIDA number **masked** (its last four digits;
-- the sealed number never leaves the database through here), whether there is an ID photo (shown
-- only through fn_admin_get_seller_id_photo), the Lipa merchant account the API signed in to (its
-- code, display name, TIN and when; none for applications sent before K6a.2), the applicant's
-- account, the decision so far, the seller's state once approved, and the applicant's earlier
-- applications.
CREATE OR REPLACE FUNCTION fn_admin_get_seller_application(p_admin_id uuid, p_application_id uuid)
RETURNS TABLE (
  application_id uuid, status seller_application_status, shop_name varchar, category shop_category, about varchar,
  region varchar, payout_network payout_network, payout_msisdn varchar, legal_name varchar, nida_last4 char(4),
  has_id_photo boolean, lipa_code varchar, lipa_name varchar, lipa_tin varchar, lipa_verified_at timestamptz,
  created_at timestamptz, reviewed_at timestamptz, reviewed_by_name varchar, reason varchar,
  user_id uuid, username citext, display_name varchar, avatar_key text, user_status user_status,
  account_created_at timestamptz, post_count int, follower_count int, reports_against int,
  seller_suspended_at timestamptz, seller_suspended_reason varchar, earlier jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  IF NOT EXISTS (SELECT 1 FROM seller_applications a WHERE a.id = p_application_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'APPLICATION_NOT_FOUND';
  END IF;

  RETURN QUERY
  SELECT a.id, a.status, a.shop_name, a.category, a.about, a.region, a.payout_network, a.payout_msisdn, a.legal_name,
         a.nida_last4, a.id_media_id IS NOT NULL, a.lipa_code, a.lipa_name, a.lipa_tin, a.lipa_verified_at, a.created_at, a.reviewed_at, adm.display_name, a.reason,
         u.id, u.username, u.display_name, av.object_key, u.status, u.created_at, u.post_count, u.follower_count,
         (SELECT count(*)::int FROM reports r WHERE r.reported_user_id = u.id),
         s.suspended_at, s.suspended_reason,
         COALESCE((SELECT jsonb_agg(jsonb_build_object('applicationId', e.id, 'status', e.status, 'shopName', e.shop_name,
                            'reason', e.reason, 'createdAt', e.created_at) ORDER BY e.created_at DESC)
                   FROM seller_applications e WHERE e.user_id = a.user_id AND e.id <> a.id), '[]'::jsonb)
  FROM seller_applications a
  JOIN users u ON u.id = a.user_id
  LEFT JOIN admin_users adm ON adm.id = a.reviewed_by_id
  LEFT JOIN sellers s ON s.application_id = a.id
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_M'
  WHERE a.id = p_application_id;
END $$;
