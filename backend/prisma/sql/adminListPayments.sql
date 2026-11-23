-- fn_admin_list_payments: GET /admin/payments?status=&flag=&cursor= (BR-SH-14, design §14, portal Shops → Payments).
-- @param {String} $1:adminId
-- @param {String} $2:status?
-- @param {String} $3:flag?
-- @param {DateTime} $4:cursorTime?
-- @param {String} $5:cursorId?
-- @param {Int} $6:limit?
SELECT attempt_id, order_id, order_number::int AS order_number, order_status::text AS order_status,
       flags::text[] AS flags, channel::text AS channel, status::text AS status, amount_tzs::int AS amount_tzs,
       bill_amount_tzs::int AS bill_amount_tzs, held_reason, gateway_message, buyer_username::text AS buyer_username,
       shop_name, created_at, settled_at
FROM fn_admin_list_payments($1::uuid, $2::payment_attempt_status, $3::order_flag, $4::timestamptz, $5::uuid, $6::int);
