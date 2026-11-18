-- fn_admin_get_seller_application (App Flow §16.11): the detail panel; the NIDA number masked; the Lipa merchant account.
-- @param {String} $1:adminId
-- @param {String} $2:applicationId
SELECT application_id, status::text AS status, shop_name, category::text AS category, about, region,
       payout_network::text AS payout_network, payout_msisdn, legal_name, nida_last4::text AS nida_last4, has_id_photo,
       lipa_code, lipa_name, lipa_tin, lipa_verified_at,
       created_at, reviewed_at, reviewed_by_name, reason,
       user_id, username::text AS username, display_name, avatar_key, user_status::text AS user_status,
       account_created_at, post_count, follower_count, reports_against, seller_suspended_at, seller_suspended_reason, earlier
FROM fn_admin_get_seller_application($1::uuid, $2::uuid);
