-- GET /payments?role=buyer|seller&status=&orderId= (payment history; App Flow §16.13): the viewer's
-- payments, newest first, keyset paging.
--   BUYER   every payment for their orders, whatever became of it, optionally only some states or
--           one order;
--   SELLER  the money their shop received: SUCCEEDED only (JA403 NOT_A_SELLER otherwise); the buyer's
--           phone number stays the buyer's.
-- Each with its order, the bill's reference, the gateway's receipt (what settled it), the other side
-- (the shop for a buyer, the buyer for a seller) and the order's flags (Refund owed, Paid twice). The
-- amount is what the gateway reported when it did, else the bill's. p_role other than BUYER or
-- SELLER: JA400 VALIDATION_FAILED.
CREATE OR REPLACE FUNCTION fn_get_payments(
  p_viewer_id   uuid,
  p_role        text,
  p_statuses    payment_attempt_status[] DEFAULT NULL,
  p_order_id    uuid        DEFAULT NULL,
  p_cursor_time timestamptz DEFAULT NULL,
  p_cursor_id   uuid        DEFAULT NULL,
  p_limit       int         DEFAULT 20)
RETURNS TABLE (
  attempt_id uuid, order_id uuid, order_number bigint, order_status order_status, flags order_flag[],
  channel payment_channel, status payment_attempt_status, msisdn varchar, amount_tzs bigint,
  gateway_message varchar, bill_reference varchar, receipt varchar, shop jsonb, buyer jsonb,
  created_at timestamptz, sent_at timestamptz, expires_at timestamptz, settled_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c record := fn__cursor(p_cursor_time, p_cursor_id, p_limit);
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  IF p_role NOT IN ('BUYER', 'SELLER') OR p_role IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'VALIDATION_FAILED';
  ELSIF p_role = 'SELLER' THEN
    PERFORM fn__assert_selling(p_viewer_id, false);
  END IF;

  RETURN QUERY
  SELECT a.id, o.id, o.number, o.status, o.flags, a.channel, a.status,
         CASE WHEN p_role = 'BUYER' THEN a.msisdn END,
         COALESCE(a.amount_tzs, b.amount_tzs),
         CASE WHEN p_role = 'BUYER' THEN a.gateway_message END,
         b.reference, a.callback_reference,
         CASE WHEN s.user_id IS NOT NULL THEN jsonb_build_object('sellerId', s.user_id, 'shopName', s.shop_name) END,
         CASE WHEN p_role = 'SELLER' THEN fn__person_json(o.buyer_id) END,
         a.created_at, a.sent_at, a.expires_at, a.settled_at
  FROM payment_attempts a
  JOIN orders o ON o.id = a.order_id
  JOIN payment_bills b ON b.id = a.bill_id
  LEFT JOIN sellers s ON s.user_id = o.seller_id
  WHERE CASE WHEN p_role = 'BUYER' THEN o.buyer_id = p_viewer_id
             ELSE o.seller_id = p_viewer_id AND a.status = 'SUCCEEDED' END
    AND (p_order_id IS NULL OR o.id = p_order_id)
    AND (p_statuses IS NULL OR a.status = ANY (p_statuses))
    AND (a.created_at, a.id) < (c.cursor_time, c.cursor_id)
  ORDER BY a.created_at DESC, a.id DESC
  LIMIT c.page_limit;
END $$;
