-- fn_record_attempt_failed: After the gateway refused a push or the card page.
-- @param {String} $1:attemptId?
-- @param {String} $2:gatewayMessage?
-- @param {String} $3:requestLogJson?
SELECT attempt_id, order_id, buyer_id, status::text AS status, seq::float8 AS seq
FROM fn_record_attempt_failed($1::uuid, $2::text, $3::text::jsonb);
