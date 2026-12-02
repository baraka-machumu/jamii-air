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
