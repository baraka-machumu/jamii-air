-- fn_get_payment_attempt: GET /payments/:id.
-- @param {String} $1:viewerId
-- @param {String} $2:attemptId?
SELECT attempt_id, order_id, order_number::int AS order_number, order_status::text AS order_status,
       channel::text AS channel, status::text AS status, msisdn, amount_tzs::int AS amount_tzs, gateway_message,
       qr_payload, created_at, sent_at, expires_at, settled_at
FROM fn_get_payment_attempt($1::uuid, $2::uuid);
