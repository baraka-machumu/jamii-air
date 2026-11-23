-- fn_expire_payment_attempt: Worker job payment.timeout (design §5.4, §7.4).
-- @param {String} $1:attemptId?
SELECT attempt_id, order_id, buyer_id, status::text AS status, changed, seq::float8 AS seq
FROM fn_expire_payment_attempt($1::uuid);
