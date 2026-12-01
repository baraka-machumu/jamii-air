-- Worker job order.payment-deadline (design §5.4, §7.4; P-6): once the worker has asked the gateway
-- one last time (G5) and nothing was paid, an order still AWAITING_PAYMENT past payment_due_at is
-- cancelled (PAYMENT_TIMEOUT) and its stock released. Anything else — paid meanwhile, cancelled, the
-- deadline not reached, a payment HELD for an admin (money moved: they decide first) — changes nothing (cancelled = false), so the job is safe to run twice.
CREATE OR REPLACE FUNCTION fn_expire_unpaid_order(p_order_id uuid)
RETURNS TABLE (order_id uuid, cancelled boolean, buyer_id uuid, seller_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o     orders%ROWTYPE;
  v_seq bigint;
BEGIN
  o := fn__lock_order(p_order_id);
  IF o.status <> 'AWAITING_PAYMENT' OR o.payment_due_at > now() OR fn__payment_held(o.id) THEN
    RETURN QUERY SELECT o.id, false, o.buyer_id, o.seller_id, NULL::bigint;
    RETURN;
  END IF;
  v_seq := fn__cancel_unpaid(o.id, 'SYSTEM', NULL, 'PAYMENT_TIMEOUT');
  RETURN QUERY SELECT o.id, true, o.buyer_id, o.seller_id, v_seq;
END $$;
