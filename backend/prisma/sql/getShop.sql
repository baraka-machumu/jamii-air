-- fn_get_shop (App Flow §16.10, Kidili K6b): a seller's shop card.
-- @param {String} $1:viewerId
-- @param {String} $2:sellerId
SELECT seller_id, username::text AS username, display_name, avatar_key, is_verified, shop_name, category::text AS category,
       region, delivery_fee_tzs::int AS delivery_fee_tzs, offers_pickup, products_on_sale, is_mine, suspended
FROM fn_get_shop($1::uuid, $2::uuid);
