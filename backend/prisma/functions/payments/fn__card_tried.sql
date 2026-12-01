-- CARD when a card page was ever opened for the order, else null: card has no callback, so the worker
-- asks the gateway (G5) about such an order before it gives up on it.
CREATE OR REPLACE FUNCTION fn__card_tried(p_order_id uuid)
RETURNS payment_channel
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  SELECT a.channel FROM payment_attempts a WHERE a.order_id = p_order_id AND a.channel = 'CARD' LIMIT 1;
$$;
