-- fn_get_order: GET /orders/:id (BR-SH-10/11, design §13, App Flow §16.8 step 6, §16.9 step 3).
-- @param {String} $1:viewerId
-- @param {String} $2:orderId?
SELECT order_id, number::int AS number, my_role, status::text AS status, fulfilment::text AS fulfilment,
       flags::text[] AS flags, items_tzs::int AS items_tzs, delivery_tzs::int AS delivery_tzs,
       total_tzs::int AS total_tzs, address, phone, note, payment_due_at, paid_at, ready_at, sent_at, delivered_at,
       completed_at, cancelled_at, cancelled_by::text AS cancelled_by, cancel_reason, problem_at, problem_details,
       refunded_at, created_at, items, shop, buyer, delivery, bill, handover_available, last_seq::int AS last_seq
FROM fn_get_order($1::uuid, $2::uuid);
