-- fn_get_my_seller (App Flow §16.9): your shop if approved, and your latest application.
-- @param {String} $1:viewerId
SELECT is_seller, shop_name, category::text AS category, region, payout_network::text AS payout_network, payout_msisdn,
       delivery_fee_tzs::int AS delivery_fee_tzs, offers_pickup, approved_at, suspended, suspended_reason,
       application_id, application_status::text AS application_status, application_shop_name, application_reason,
       applied_at, reviewed_at
FROM fn_get_my_seller($1::uuid);
