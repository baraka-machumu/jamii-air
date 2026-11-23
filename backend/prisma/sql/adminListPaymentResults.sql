-- fn_admin_list_payment_results: GET /admin/payment-results?processing=&cursor= (BR-SH-14, design §14).
-- @param {String} $1:adminId
-- @param {String} $2:processing?
-- @param {DateTime} $3:cursorTime?
-- @param {String} $4:cursorId?
-- @param {Int} $5:limit?
SELECT result_id, source::text AS source, reference, bill_reference, order_id, order_number::int AS order_number,
       attempt_id, outcome::text AS outcome, amount_tzs::int AS amount_tzs, merchant_code, result_code,
       result_message, processing::text AS processing, reason, source_ip, received_at
FROM fn_admin_list_payment_results($1::uuid, $2::payment_result_processing, $3::timestamptz, $4::uuid, $5::int);
