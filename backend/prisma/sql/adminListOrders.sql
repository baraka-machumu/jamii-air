-- fn_admin_list_orders: GET /admin/orders?status=&flag=&q=&cursor= (BR-SH-14, design §14, portal Shops → Orders).
-- @param {String} $1:adminId
-- @param {String} $2:status?
-- @param {String} $3:flag?
-- @param {String} $4:query?
-- @param {DateTime} $5:cursorTime?
-- @param {String} $6:cursorId?
-- @param {Int} $7:limit?
SELECT order_id, number::int AS number, status::text AS status, fulfilment::text AS fulfilment,
       flags::text[] AS flags, total_tzs::int AS total_tzs, item_count, buyer_id,
       buyer_username::text AS buyer_username, seller_id, seller_username::text AS seller_username, shop_name,
       bill_status::text AS bill_status, delivery_status::text AS delivery_status, created_at
FROM fn_admin_list_orders($1::uuid, $2::order_status, $3::order_flag, $4::text, $5::timestamptz, $6::uuid, $7::int);
