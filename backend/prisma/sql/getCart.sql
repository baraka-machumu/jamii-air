-- fn_get_cart: GET /cart (BR-SH-07, design §4.1, App Flow §16.8 step 3).
-- @param {String} $1:viewerId
SELECT seller_id, shop_name, shop_username::text AS shop_username, shop_avatar_key,
       delivery_fee_tzs::int AS delivery_fee_tzs, pickup_available, lines, items_tzs::int AS items_tzs, line_count,
       can_checkout
FROM fn_get_cart($1::uuid);
