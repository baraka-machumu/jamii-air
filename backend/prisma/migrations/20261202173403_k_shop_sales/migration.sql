-- Kidili K6 (tracker P8): receipts, the seller's sales summary and transactions. fn_get_orders takes a
-- date range and returns when and how each order was paid: new arguments and columns change its
-- signature, so the old version is dropped first (the grants block below puts EXECUTE back).
-- fn_get_shop_summary is new.
DROP FUNCTION fn_get_orders(uuid, text, order_status[], timestamptz, uuid, int);

-- @function orders/fn_get_orders.sql
-- GET /orders?role=buyer|seller&status= (BR-SH-10/11, App Flow §16.8 step 6 My orders, §16.9 step 3
-- My shop → Orders): the viewer's orders as buyer, or their shop's as seller (JA403 NOT_A_SELLER
-- otherwise), newest first, keyset paging, optionally only some states. Each with its total, how many
-- items, the first item, the other side (the shop for a buyer, the buyer for a seller) and the
-- delivery's state. p_role other than BUYER or SELLER: JA400 VALIDATION_FAILED.
-- p_from / p_to (K6 P8, My shop → Transactions): only orders placed in [p_from, p_to). Each row also
-- says when it was paid and with which channel (the newest SUCCEEDED attempt), for the seller's list.
-- A seller sees an order from the moment it is placed (AWAITING_PAYMENT included, owner 2026-12-02).
CREATE OR REPLACE FUNCTION fn_get_orders(
  p_viewer_id   uuid,
  p_role        text,
  p_statuses    order_status[] DEFAULT NULL,
  p_cursor_time timestamptz    DEFAULT NULL,
  p_cursor_id   uuid           DEFAULT NULL,
  p_limit       int            DEFAULT 20,
  p_from        timestamptz    DEFAULT NULL,
  p_to          timestamptz    DEFAULT NULL)
RETURNS TABLE (
  order_id uuid, number bigint, status order_status, fulfilment fulfilment, flags order_flag[],
  total_tzs bigint, item_count int, first_item jsonb, shop jsonb, buyer jsonb,
  delivery_status delivery_status, created_at timestamptz, paid_at timestamptz, paid_channel payment_channel)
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
  SELECT o.id, o.number, o.status, o.fulfilment, o.flags, o.total_tzs,
         (SELECT count(*)::int FROM order_items i WHERE i.order_id = o.id),
         (SELECT jsonb_build_object('name', i.name, 'optionLabel', i.option_label, 'cover', i.cover, 'quantity', i.quantity)
          FROM order_items i WHERE i.order_id = o.id ORDER BY i.position LIMIT 1),
         CASE WHEN s.user_id IS NOT NULL THEN jsonb_build_object('sellerId', s.user_id, 'shopName', s.shop_name) END,
         CASE WHEN p_role = 'SELLER' THEN fn__person_json(o.buyer_id) END,
         d.status, o.created_at, o.paid_at,
         (SELECT a.channel FROM payment_attempts a
          WHERE a.order_id = o.id AND a.status = 'SUCCEEDED' ORDER BY a.settled_at DESC NULLS LAST LIMIT 1)
  FROM orders o
  LEFT JOIN sellers s ON s.user_id = o.seller_id
  LEFT JOIN deliveries d ON d.order_id = o.id
  WHERE CASE WHEN p_role = 'BUYER' THEN o.buyer_id = p_viewer_id ELSE o.seller_id = p_viewer_id END
    AND (p_statuses IS NULL OR o.status = ANY (p_statuses))
    AND (p_from IS NULL OR o.created_at >= p_from)
    AND (p_to IS NULL OR o.created_at < p_to)
    AND (o.created_at, o.id) < (c.cursor_time, c.cursor_id)
  ORDER BY o.created_at DESC, o.id DESC
  LIMIT c.page_limit;
END $$;
-- @end-function

-- @function orders/fn_get_shop_summary.sql
-- GET /shop/summary?from=&to= (K6 P8, My shop → Sales summary): the shop's day-by-day totals from p_from
-- to p_to (calendar days in Tanzania, both included, at most 93 days), newest day first, every day
-- present even when nothing happened. Per day:
--   orders_placed    orders created that day (any state, unpaid included);
--   orders_paid      orders whose payment came that day (paid_at);
--   payments         SUCCEEDED payment attempts settled that day (a second payment of a paid-twice
--                    order counts: the money did arrive, and a refund is owed for it);
--   received_tzs     what those payments brought into the shop's Lipa account (the gateway's amount,
--                    else the bill's);
--   orders_cancelled orders cancelled that day;
--   orders_delivered orders delivered or collected that day.
-- Only the viewer's own shop (JA403 NOT_A_SELLER otherwise; a suspended shop still sees its past).
-- JA400 VALIDATION_FAILED: a missing date, p_to before p_from, or more than 93 days.
CREATE OR REPLACE FUNCTION fn_get_shop_summary(
  p_viewer_id uuid,
  p_from      date,
  p_to        date)
RETURNS TABLE (
  day date, orders_placed int, orders_paid int, payments int, received_tzs bigint,
  orders_cancelled int, orders_delivered int)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_zone  constant text := 'Africa/Dar_es_Salaam';
  v_start timestamptz;
  v_end   timestamptz;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_selling(p_viewer_id, false);
  IF p_from IS NULL OR p_to IS NULL OR p_to < p_from OR p_to - p_from > 92 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'VALIDATION_FAILED';
  END IF;
  v_start := p_from::timestamp AT TIME ZONE v_zone;
  v_end   := (p_to + 1)::timestamp AT TIME ZONE v_zone;

  RETURN QUERY
  WITH mine AS (
    SELECT o.id, o.created_at, o.paid_at, o.cancelled_at, o.delivered_at
    FROM orders o
    WHERE o.seller_id = p_viewer_id
      AND (o.created_at >= v_start OR o.paid_at >= v_start OR o.cancelled_at >= v_start OR o.delivered_at >= v_start)
  ),
  placed AS (
    SELECT (m.created_at AT TIME ZONE v_zone)::date AS d, count(*)::int AS n FROM mine m
    WHERE m.created_at >= v_start AND m.created_at < v_end GROUP BY 1
  ),
  paid AS (
    SELECT (m.paid_at AT TIME ZONE v_zone)::date AS d, count(*)::int AS n FROM mine m
    WHERE m.paid_at >= v_start AND m.paid_at < v_end GROUP BY 1
  ),
  cancelled AS (
    SELECT (m.cancelled_at AT TIME ZONE v_zone)::date AS d, count(*)::int AS n FROM mine m
    WHERE m.cancelled_at >= v_start AND m.cancelled_at < v_end GROUP BY 1
  ),
  delivered AS (
    SELECT (m.delivered_at AT TIME ZONE v_zone)::date AS d, count(*)::int AS n FROM mine m
    WHERE m.delivered_at >= v_start AND m.delivered_at < v_end GROUP BY 1
  ),
  money AS (
    SELECT (a.settled_at AT TIME ZONE v_zone)::date AS d, count(*)::int AS n,
           sum(COALESCE(a.amount_tzs, b.amount_tzs))::bigint AS tzs
    FROM payment_attempts a
    JOIN orders o ON o.id = a.order_id
    JOIN payment_bills b ON b.id = a.bill_id
    WHERE o.seller_id = p_viewer_id AND a.status = 'SUCCEEDED'
      AND a.settled_at >= v_start AND a.settled_at < v_end
    GROUP BY 1
  )
  SELECT g.d, COALESCE(pl.n, 0), COALESCE(pd.n, 0), COALESCE(mo.n, 0), COALESCE(mo.tzs, 0)::bigint,
         COALESCE(ca.n, 0), COALESCE(de.n, 0)
  FROM (SELECT x::date AS d FROM generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') x) g
  LEFT JOIN placed pl ON pl.d = g.d
  LEFT JOIN paid pd ON pd.d = g.d
  LEFT JOIN cancelled ca ON ca.d = g.d
  LEFT JOIN delivered de ON de.d = g.d
  LEFT JOIN money mo ON mo.d = g.d
  ORDER BY g.d DESC;
END $$;
-- @end-function

-- @grants (prisma/grants.sql)
-- Runtime-role grants (Schema §9, TRD SP-05 / SR-01). Idempotent: appended to every
-- migration that adds functions. Table column grants live in the migration that adds the table.

-- Only jamii_app (and the owner) may use the schema.
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO jamii_app;

-- New functions are not executable by PUBLIC. Extension functions (citext, pg_trgm) keep
-- their PUBLIC grant: jamii_app's simple reads need the citext operators.
ALTER DEFAULT PRIVILEGES FOR ROLE jamii_owner IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- fn_*: EXECUTE for jamii_app. fn__* (internal helpers): nobody but the owner.
DO $$
DECLARE
  f record;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure AS sig, p.proname
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname LIKE 'fn\_%'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f.sig);
    IF f.proname LIKE 'fn\_\_%' THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM jamii_app', f.sig);
    ELSE
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO jamii_app', f.sig);
    END IF;
  END LOOP;
END $$;
-- @end-grants
