-- fn_record_bill_failed: After G1 failed (design §5.2).
-- @param {String} $1:billId?
-- @param {String} $2:error?
-- @param {Boolean} $3:giveUp?
-- @param {String} $4:requestLogJson?
SELECT order_id, bill_status::text AS bill_status, tries, buyer_id, seq::float8 AS seq
FROM fn_record_bill_failed($1::uuid, $2::text, $3::boolean, $4::text::jsonb);
