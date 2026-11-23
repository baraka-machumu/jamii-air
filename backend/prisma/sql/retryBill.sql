-- fn_retry_bill: POST /orders/:id/bill/retry (design §5.2).
-- @param {String} $1:viewerId
-- @param {String} $2:orderId?
SELECT bill_id, bill_status::text AS bill_status
FROM fn_retry_bill($1::uuid, $2::uuid);
