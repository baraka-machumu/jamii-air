-- GET /me/seller (App Flow §16.9 steps 1, 3): where the viewer stands as a seller — their shop if
-- approved (with its delivery fee, pick-up and whether it is suspended), and their latest
-- application with its state and, when rejected, the reason. Never the NIDA number or the photo.
CREATE OR REPLACE FUNCTION fn_get_my_seller(p_viewer_id uuid)
RETURNS TABLE (
  is_seller boolean, shop_name varchar, category shop_category, region varchar, payout_network payout_network,
  payout_msisdn varchar, delivery_fee_tzs bigint, offers_pickup boolean, approved_at timestamptz,
  suspended boolean, suspended_reason varchar,
  application_id uuid, application_status seller_application_status, application_shop_name varchar,
  application_reason varchar, applied_at timestamptz, reviewed_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  RETURN QUERY
  SELECT s.user_id IS NOT NULL, s.shop_name, s.category, s.region, s.payout_network, s.payout_msisdn,
         s.delivery_fee_tzs, s.offers_pickup, s.approved_at, s.suspended_at IS NOT NULL, s.suspended_reason,
         a.id, a.status, a.shop_name, a.reason, a.created_at, a.reviewed_at
  FROM (SELECT p_viewer_id AS id) v
  LEFT JOIN sellers s ON s.user_id = v.id
  LEFT JOIN LATERAL (
    SELECT x.* FROM seller_applications x WHERE x.user_id = v.id ORDER BY x.created_at DESC LIMIT 1
  ) a ON true;
END $$;
