-- fn_start_payment_attempt: POST /orders/:id/payments.
-- @param {String} $1:viewerId
-- @param {String} $2:orderId?
-- @param {String} $3:channel?
-- @param {String} $4:msisdn?
-- @param {String} $5:idempotencyKey?
-- @param {String} $6:requestHash?
-- @param {Int} $7:maxPushes?
-- @param {Int} $8:waitSeconds?
SELECT attempt_id, status::text AS status, channel::text AS channel, msisdn, replayed,
       order_number::int AS order_number, bill_reference, gateway_ref, amount_tzs::int AS amount_tzs, merchant_code,
       qr_payload, expires_at
FROM fn_start_payment_attempt(
  $1::uuid,
  $2::uuid,
  $3::payment_channel,
  $4::text,
  $5::text,
  $6::text,
  $7::int,
  $8::int);
