-- fn_check_seller_merchant (BR-SH-02, Kidili K6a.2): the viewer may apply with this Lipa code; raises otherwise.
-- @param {String} $1:viewerId
-- @param {String} $2:lipaCode
SELECT lipa_code FROM fn_check_seller_merchant($1::uuid, $2::text);
