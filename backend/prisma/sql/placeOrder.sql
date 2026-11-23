-- fn_place_order: POST /checkout (BR-SH-07/08, design §5.2, App Flow §16.8 step 4).
-- @param {String} $1:viewerId
-- @param {String} $2:sellerId?
-- @param {String} $3:fulfilment?
-- @param {String} $4:addressJson?
-- @param {String} $5:phone?
-- @param {String} $6:note?
-- @param {String} $7:idempotencyKey?
-- @param {String} $8:requestHash?
-- @param {Int} $9:paymentMinutes?
SELECT order_id, number::int AS number, bill_id, replayed
FROM fn_place_order(
  $1::uuid,
  $2::uuid,
  $3::fulfilment,
  $4::text::jsonb,
  $5::text,
  $6::text,
  $7::text,
  $8::text,
  $9::int);
