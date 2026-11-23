-- fn_get_attempt_context: For the API and the payment jobs (design §5.3, §7.4).
-- @param {String} $1:attemptId?
SELECT attempt_id, order_id, order_number::int AS order_number, order_status::text AS order_status, buyer_id,
       channel::text AS channel, msisdn, status::text AS status, bill_id, bill_reference, gateway_ref,
       amount_tzs::int AS amount_tzs, merchant_code, created_at, sent_at, expires_at
FROM fn_get_attempt_context($1::uuid);
