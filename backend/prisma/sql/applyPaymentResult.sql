-- fn_apply_payment_result: POST /payments/callback after the envelope checked out (G6), and every gateway status answer the API or worker acted on (G5).
-- @param {String} $1:source?
-- @param {String} $2:reference?
-- @param {String} $3:billReference?
-- @param {String} $4:outcome?
-- @param {Int} $5:amountTzs?
-- @param {String} $6:merchantCode?
-- @param {String} $7:transactionRef?
-- @param {String} $8:resultCode?
-- @param {String} $9:resultMessage?
-- @param {String} $10:sourceIp?
-- @param {String} $11:payloadJson?
-- @param {String} $12:attemptId?
-- @param {String} $13:handoverHashHex?
-- @param {String} $14:handoverSealHex?
SELECT result, processing::text AS processing, order_id, attempt_id, order_status::text AS order_status,
       attempt_status::text AS attempt_status, flags::text[] AS flags, buyer_id, seller_id, notification_ids,
       seq::float8 AS seq
FROM fn_apply_payment_result(
  $1::payment_result_source,
  $2::text,
  $3::text,
  $4::payment_outcome,
  $5::bigint,
  $6::text,
  $7::text,
  $8::text,
  $9::text,
  $10::text,
  $11::text::jsonb,
  $12::uuid,
  decode($13::text, 'hex'),
  decode($14::text, 'hex'));
