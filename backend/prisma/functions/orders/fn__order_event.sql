-- Appends one row to an order's timeline (design §6, §7.3) and returns its id, the `seq` the API
-- sends with order.updated / payment.updated / delivery.updated and the app catches up from
-- (GET /orders/:id/events?after=). Every procedure that moves an order, its payment or its delivery
-- calls it in the same transaction.
CREATE OR REPLACE FUNCTION fn__order_event(
  p_order_id uuid,
  p_kind     order_event_kind,
  p_status   text,
  p_actor    order_actor,
  p_actor_id uuid,
  p_note     text  DEFAULT NULL,
  p_data     jsonb DEFAULT NULL)
RETURNS bigint
LANGUAGE sql VOLATILE
SET search_path = public, pg_temp
AS $$
  INSERT INTO order_events (order_id, kind, status, actor, actor_id, note, data)
  VALUES (p_order_id, p_kind, p_status, p_actor, p_actor_id, NULLIF(btrim(p_note), ''),
          NULLIF(jsonb_strip_nulls(p_data), '{}'::jsonb))
  RETURNING id
$$;
