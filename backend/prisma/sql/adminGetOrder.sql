-- fn_admin_get_order: GET /admin/orders/:id.
-- @param {String} $1:adminId
-- @param {String} $2:orderId?
SELECT order_id, number::int AS number, status::text AS status, fulfilment::text AS fulfilment,
       flags::text[] AS flags, items_tzs::int AS items_tzs, delivery_tzs::int AS delivery_tzs,
       total_tzs::int AS total_tzs, address, phone, note, payment_due_at, paid_at, delivered_at, completed_at,
       cancelled_at, cancelled_by::text AS cancelled_by, cancel_reason, problem_at, problem_details, refunded_at,
       handover_tries, created_at, items, buyer, seller, events, bill, attempts, results, delivery, history,
       location_points
FROM fn_admin_get_order($1::uuid, $2::uuid);
