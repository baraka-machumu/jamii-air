-- fn_update_product (BR-SH-04, Kidili K6b): the whole product again; the new photos to enqueue.
-- @param {String} $1:viewerId
-- @param {String} $2:productId
-- @param {String} $3:name
-- @param {String} $4:category
-- @param {String} $5:description?
-- @param {Int} $6:priceTzs
-- @param {Boolean} $7:pickupAllowed
-- @param {String} $8:mediaIdsJson
-- @param {String} $9:optionsJson
SELECT product_id, media_to_process::text[] AS media_to_process
FROM fn_update_product($1::uuid, $2::uuid, $3::text, $4::shop_category, $5::text, $6::bigint, $7::boolean,
  ARRAY(SELECT jsonb_array_elements_text($8::text::jsonb)::uuid), $9::text::jsonb);
