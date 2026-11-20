-- GET /admin/payments?status=&flag=&cursor= (BR-SH-14, design §14, portal Shops → Payments): payment
-- attempts, newest first — the queues are p_status HELD (wrong amount or merchant), and p_flag
-- DOUBLE_PAID or REFUND_OWED on the order. Each with its order, the buyer and the shop.
CREATE OR REPLACE FUNCTION fn_admin_list_payments(
  p_admin_id    uuid,
  p_status      payment_attempt_status DEFAULT NULL,
  p_flag        order_flag             DEFAULT NULL,
  p_cursor_time timestamptz            DEFAULT NULL,
  p_cursor_id   uuid                   DEFAULT NULL,
  p_limit       int                    DEFAULT 20)
RETURNS TABLE (
  attempt_id uuid, order_id uuid, order_number bigint, order_status order_status, flags order_flag[],
  channel payment_channel, status payment_attempt_status, amount_tzs bigint, bill_amount_tzs bigint,
  held_reason varchar, gateway_message varchar, buyer_username citext, shop_name varchar,
  created_at timestamptz, settled_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c record := fn__cursor(p_cursor_time, p_cursor_id, p_limit);
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  RETURN QUERY
  SELECT a.id, o.id, o.number, o.status, o.flags, a.channel, a.status, a.amount_tzs, b.amount_tzs,
         a.held_reason, a.gateway_message, bu.username, s.shop_name, a.created_at, a.settled_at
  FROM payment_attempts a
  JOIN orders o ON o.id = a.order_id
  JOIN payment_bills b ON b.id = a.bill_id
  LEFT JOIN users bu ON bu.id = o.buyer_id
  LEFT JOIN sellers s ON s.user_id = o.seller_id
  WHERE (p_status IS NULL OR a.status = p_status)
    AND (p_flag IS NULL OR p_flag = ANY (o.flags))
    AND (a.created_at, a.id) < (c.cursor_time, c.cursor_id)
  ORDER BY a.created_at DESC, a.id DESC
  LIMIT c.page_limit;
END $$;
