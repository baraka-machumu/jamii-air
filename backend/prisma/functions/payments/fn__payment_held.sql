-- Whether an order has a payment HELD for an admin (SP-05): money moved, so until the admin decides the
-- order is not paid again, cancelled, timed out or replaced.
CREATE OR REPLACE FUNCTION fn__payment_held(p_order_id uuid)
RETURNS boolean
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (SELECT 1 FROM payment_attempts a WHERE a.order_id = p_order_id AND a.status = 'HELD');
$$;
