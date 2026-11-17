-- fn_create_product (BR-SH-04, Kidili K6b): an approved seller lists a product; the photos to enqueue.
-- @param {String} $1:viewerId
-- @param {String} $2:name
-- @param {String} $3:category
-- @param {String} $4:description?
-- @param {Int} $5:priceTzs
-- @param {Boolean} $6:pickupAllowed
-- @param {String} $7:mediaIdsJson
-- @param {String} $8:optionsJson
-- @param {String} $9:idempotencyKey?
-- @param {String} $10:requestHash?
SELECT product_id, media_to_process::text[] AS media_to_process, replayed
FROM fn_create_product($1::uuid, $2::text, $3::shop_category, $4::text, $5::bigint, $6::boolean,
  ARRAY(SELECT jsonb_array_elements_text($7::text::jsonb)::uuid), $8::text::jsonb, $9::text, $10::text);
