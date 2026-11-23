-- fn_get_order_events: GET /orders/:id/events?after=<seq> (design §7.3).
-- @param {String} $1:viewerId
-- @param {String} $2:orderId?
-- @param {Int} $3:after?
-- @param {Int} $4:limit?
SELECT seq::float8 AS seq, kind::text AS kind, status, actor::text AS actor, note, data, at
FROM fn_get_order_events($1::uuid, $2::uuid, $3::bigint, $4::int);
