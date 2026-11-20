-- Locks an order for a change, in the one order every payment procedure uses (security doc SP-06):
-- the bill first, then the order. Unknown: JA404 ORDER_NOT_FOUND. The caller then checks who may act.
CREATE OR REPLACE FUNCTION fn__lock_order(p_order_id uuid)
RETURNS orders
LANGUAGE plpgsql VOLATILE
SET search_path = public, pg_temp
AS $$
DECLARE
  o orders%ROWTYPE;
BEGIN
  PERFORM 1 FROM payment_bills b WHERE b.order_id = p_order_id FOR UPDATE;
  SELECT x.* INTO o FROM orders x WHERE x.id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  END IF;
  RETURN o;
END $$;
