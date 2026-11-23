-- fn_get_bill_to_issue: For the API and the bill.issue job.
-- @param {String} $1:billId?
SELECT bill_id, order_id, order_number::int AS order_number, order_status::text AS order_status, reference,
       amount_tzs::int AS amount_tzs, merchant_code, expires_at, status::text AS status, tries, buyer_name
FROM fn_get_bill_to_issue($1::uuid);
