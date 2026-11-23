-- fn_list_payment_work: The payment jobs' sweep (design §7.4).
-- @param {String} $1:kind?
-- @param {Int} $2:limit?
SELECT kind, id, order_id, channel::text AS channel, gateway_ref, due_at
FROM fn_list_payment_work($1::text, $2::int);
