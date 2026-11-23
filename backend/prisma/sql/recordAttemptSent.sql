-- fn_record_attempt_sent: After the gateway accepted a push (G2 / G3) or opened the card page (G4) (design §5.3).
-- @param {String} $1:attemptId?
-- @param {String} $2:providerRef?
-- @param {String} $3:gatewayMessage?
-- @param {String} $4:requestLogJson?
-- @param {Int} $5:expiresSeconds?
SELECT attempt_id, order_id, buyer_id, status::text AS status, expires_at, seq::float8 AS seq
FROM fn_record_attempt_sent($1::uuid, $2::text, $3::text, $4::text::jsonb, $5::int);
