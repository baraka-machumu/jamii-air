-- fn_get_orders: GET /orders?role=buyer|seller&status=&from=&to= (BR-SH-10/11, App Flow §16.8 step 6 My orders, §16.9 step 3 My shop → Orders, K6 P8 Transactions).
-- @param {String} $1:viewerId
-- @param {String} $2:role?
-- @param {String} $3:statusesJson?
-- @param {DateTime} $4:cursorTime?
-- @param {String} $5:cursorId?
-- @param {Int} $6:limit?
-- @param {DateTime} $7:from?
-- @param {DateTime} $8:to?
SELECT order_id, number::int AS number, status::text AS status, fulfilment::text AS fulfilment,
       flags::text[] AS flags, total_tzs::int AS total_tzs, item_count, first_item, shop, buyer,
       delivery_status::text AS delivery_status, created_at, paid_at, paid_channel::text AS paid_channel
FROM fn_get_orders(
  $1::uuid,
  $2::text,
  CASE WHEN $3::text IS NULL THEN NULL ELSE ARRAY(SELECT jsonb_array_elements_text($3::text::jsonb)::order_status) END,
  $4::timestamptz,
  $5::uuid,
  $6::int,
  $7::timestamptz,
  $8::timestamptz);
