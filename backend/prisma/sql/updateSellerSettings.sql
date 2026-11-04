-- fn_update_seller_settings (Q-K5): the one delivery fee per shop order and pick-up.
-- @param {String} $1:viewerId
-- @param {Json} $2:patch
SELECT delivery_fee_tzs::int AS delivery_fee_tzs, offers_pickup FROM fn_update_seller_settings($1::uuid, $2::jsonb);
