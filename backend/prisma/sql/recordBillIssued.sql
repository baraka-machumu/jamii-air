-- fn_record_bill_issued: After G1 answered with Status 0 and a reference.
-- @param {String} $1:billId?
-- @param {String} $2:gatewayRef?
-- @param {String} $3:qrPayload?
-- @param {String} $4:requestLogJson?
SELECT order_id, bill_status::text AS bill_status, order_status::text AS order_status, buyer_id, seq::float8 AS seq
FROM fn_record_bill_issued($1::uuid, $2::text, $3::text, $4::text::jsonb);
