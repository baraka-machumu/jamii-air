-- fn_maint_auto_complete_orders: Hourly.
-- @param {Int} $1:days?
-- @param {Int} $2:batch?
SELECT order_id, buyer_id, seller_id, notification_id, seq::float8 AS seq
FROM fn_maint_auto_complete_orders($1::int, $2::int);
