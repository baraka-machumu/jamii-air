-- fn_get_payments: GET /payments?role=buyer|seller&status=&orderId= (payment history).
-- @param {String} $1:viewerId
-- @param {String} $2:role?
-- @param {String} $3:statusesJson?
-- @param {String} $4:orderId?
-- @param {DateTime} $5:cursorTime?
-- @param {String} $6:cursorId?
-- @param {Int} $7:limit?
SELECT attempt_id, order_id, order_number::int AS order_number, order_status::text AS order_status, flags::text[] AS flags,
       channel::text AS channel, status::text AS status, msisdn, amount_tzs::int AS amount_tzs, gateway_message,
       bill_reference, receipt, shop, buyer, created_at, sent_at, expires_at, settled_at
FROM fn_get_payments(
  $1::uuid,
  $2::text,
  CASE WHEN $3::text IS NULL THEN NULL ELSE ARRAY(SELECT jsonb_array_elements_text($3::text::jsonb)::payment_attempt_status) END,
  $4::uuid,
  $5::timestamptz,
  $6::uuid,
  $7::int);
