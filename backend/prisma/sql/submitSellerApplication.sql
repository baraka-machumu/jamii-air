-- fn_submit_seller_application (BR-SH-02, Kidili K6a, K6a.2): PENDING; the ID photo to enqueue. The NIDA number arrives sealed; the Lipa account was checked by the API.
-- @param {String} $1:viewerId
-- @param {String} $2:shopName
-- @param {String} $3:category
-- @param {String} $4:about?
-- @param {String} $5:region
-- @param {String} $6:payoutNetwork
-- @param {String} $7:payoutMsisdn
-- @param {String} $8:legalName
-- @param {String} $9:nidaSealedHex
-- @param {String} $10:nidaLast4
-- @param {String} $11:idMediaId
-- @param {Boolean} $12:rulesAccepted
-- @param {String} $13:lipaCode
-- @param {String} $14:lipaName?
-- @param {String} $15:lipaTin?
SELECT application_id, status::text AS status, media_to_process::text[] AS media_to_process
FROM fn_submit_seller_application($1::uuid, $2::text, $3::shop_category, $4::text, $5::text, $6::payout_network, $7::text,
  $8::text, decode($9::text, 'hex'), $10::text, $11::uuid, $12::boolean, $13::text, $14::text, $15::text);
