-- POST /checkout (BR-SH-07/08, design §5.2, App Flow §16.8 step 4): one shop's cart lines become one
-- order (P-1) with a bill to pay the shop's Lipa account (D-23). Prices, the delivery fee and the
-- total come from the database, never the app (security doc SP-06). In one transaction:
--   1. the shop must be selling and able to take payments: JA404 SHOP_NOT_FOUND (none, not active,
--      a block), JA409 SHOP_SUSPENDED, JA409 SHOP_CANNOT_TAKE_PAYMENT (no Lipa code); never your own
--      (JA400 OWN_SHOP);
--   2. JA400 CHECKOUT_INVALID: phone not +255 and 9 digits, note over 300, a delivery without an
--      address text of 5–300 (region ≤ 40, landmark ≤ 200, lat / lng in range when given);
--      JA400 PICKUP_NOT_AVAILABLE when the shop or a product does not allow pick-up;
--   3. an earlier unpaid order of the same shop is cancelled first (REPLACED), unless it is HELD for
--      an admin (JA409 PAYMENT_BEING_CHECKED). While a prompt for it may still be on the phone, the
--      same checkout (items, prices, how, phone, address, note) returns that order (replayed = true)
--      so the buyer can send the prompt again; a different checkout still replaces it;
--   4. the cart lines (locked): none → JA409 CART_EMPTY; any flag (fn__cart_lines) → JA409
--      CART_CHANGED, so the app shows the change first;
--   5. the stock is reserved (product_options.reserved), the order written AWAITING_PAYMENT with
--      payment_due_at = now + p_payment_minutes (P-6), its items frozen (name, option, cover, price),
--      an event, and the bill PENDING with reference KDL-<number>, the total and the seller's Lipa
--      code, expiring 10 minutes after the order's deadline.
-- After commit the API asks the gateway for the bill (G1). The cart lines stay until the order is
-- paid (BR-SH-09). Idempotency-Key: a repeat returns the first order (replayed = true).
CREATE OR REPLACE FUNCTION fn_place_order(
  p_viewer_id       uuid,
  p_seller_id       uuid,
  p_fulfilment      fulfilment,
  p_address         jsonb,
  p_phone           text,
  p_note            text,
  p_idempotency_key text,
  p_request_hash    text,
  p_payment_minutes int DEFAULT 30)
RETURNS TABLE (order_id uuid, number bigint, bill_id uuid, replayed boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c_route  constant text := 'POST /checkout';
  v_replay jsonb;
  s        sellers%ROWTYPE;
  v_prev   uuid;
  v_note   text := NULLIF(btrim(p_note), '');
  v_addr   jsonb;
  v_lines  int;
  v_done   int;
  v_items  bigint;
  v_fee    bigint;
  v_order  uuid;
  v_number bigint;
  v_due    timestamptz := now() + make_interval(mins => GREATEST(COALESCE(p_payment_minutes, 30), 1));
  v_bill   uuid;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  IF p_idempotency_key IS NOT NULL THEN
    v_replay := fn__claim_idempotency_key(p_viewer_id, p_idempotency_key, c_route, p_request_hash);
    IF v_replay IS NOT NULL THEN
      RETURN QUERY SELECT o.id, o.number, b.id, true
                   FROM orders o JOIN payment_bills b ON b.order_id = o.id
                   WHERE o.id = (v_replay->>'orderId')::uuid;
      RETURN;
    END IF;
  END IF;

  -- 1. The shop.
  IF p_seller_id = p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'OWN_SHOP';
  END IF;
  SELECT x.* INTO s FROM sellers x JOIN users u ON u.id = x.user_id AND u.status = 'ACTIVE'
  WHERE x.user_id = p_seller_id AND NOT fn__is_blocked_either_way(p_viewer_id, x.user_id)
  FOR SHARE OF x;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'SHOP_NOT_FOUND';
  ELSIF s.suspended_at IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'SHOP_SUSPENDED';
  ELSIF s.lipa_code IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'SHOP_CANNOT_TAKE_PAYMENT';
  END IF;

  -- 2. What the buyer typed.
  IF p_fulfilment = 'DELIVERY' THEN
    IF jsonb_typeof(p_address) IS DISTINCT FROM 'object'
       OR length(btrim(COALESCE(p_address->>'text', ''))) NOT BETWEEN 5 AND 300
       OR length(btrim(COALESCE(p_address->>'region', ''))) > 40
       OR length(btrim(COALESCE(p_address->>'landmark', ''))) > 200
       OR (p_address ? 'lat' AND jsonb_typeof(p_address->'lat') <> 'null'
           AND (jsonb_typeof(p_address->'lat') <> 'number' OR (p_address->>'lat')::numeric NOT BETWEEN -90 AND 90))
       OR (p_address ? 'lng' AND jsonb_typeof(p_address->'lng') <> 'null'
           AND (jsonb_typeof(p_address->'lng') <> 'number' OR (p_address->>'lng')::numeric NOT BETWEEN -180 AND 180))
       OR ((p_address->'lat') IS NULL OR jsonb_typeof(p_address->'lat') = 'null')
          <> ((p_address->'lng') IS NULL OR jsonb_typeof(p_address->'lng') = 'null') THEN
      RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'CHECKOUT_INVALID';
    END IF;
    v_addr := jsonb_strip_nulls(jsonb_build_object(
      'text', btrim(p_address->>'text'), 'region', NULLIF(btrim(p_address->>'region'), ''),
      'landmark', NULLIF(btrim(p_address->>'landmark'), ''),
      'lat', p_address->'lat', 'lng', p_address->'lng'));
  ELSIF p_fulfilment IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'CHECKOUT_INVALID';
  END IF;
  IF p_phone IS NULL OR p_phone !~ '^\+255[0-9]{9}$' OR length(v_note) > 300 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'CHECKOUT_INVALID';
  END IF;

  -- 3. An earlier unpaid order of this shop gives way. While its payment is under way (a prompt may
  --    still reach the phone: networks are slow), the same checkout again returns that order, so the
  --    buyer can send the prompt again from its pay screen; a different one replaces it (a late
  --    approval of the old prompt is still settled: fn__settle_success).
  FOR v_prev IN
    SELECT o.id FROM orders o
    WHERE o.buyer_id = p_viewer_id AND o.seller_id = p_seller_id AND o.status = 'AWAITING_PAYMENT'
  LOOP
    PERFORM fn__lock_order(v_prev);
    IF fn__payment_held(v_prev) THEN
      RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'PAYMENT_BEING_CHECKED';
    END IF;
    IF EXISTS (SELECT 1 FROM payment_attempts a
               WHERE a.order_id = v_prev AND a.channel <> 'QR'
                 AND a.status IN ('CREATED', 'SENT', 'PENDING_CONFIRMATION')
                 AND (a.expires_at IS NULL OR a.expires_at > now()))
       AND EXISTS (SELECT 1 FROM orders o
                   WHERE o.id = v_prev AND o.fulfilment = p_fulfilment AND o.phone = p_phone
                     AND o.note IS NOT DISTINCT FROM v_note AND o.address IS NOT DISTINCT FROM v_addr
                     AND o.delivery_tzs = CASE WHEN p_fulfilment = 'DELIVERY' THEN s.delivery_fee_tzs ELSE 0 END)
       AND NOT EXISTS (
         (SELECT i.product_option_id, i.price_tzs, i.quantity FROM order_items i WHERE i.order_id = v_prev)
         EXCEPT
         (SELECT l.product_option_id, l.price_tzs, l.quantity FROM fn__cart_lines(p_viewer_id, p_seller_id) l))
       AND NOT EXISTS (
         (SELECT l.product_option_id, l.price_tzs, l.quantity FROM fn__cart_lines(p_viewer_id, p_seller_id) l)
         EXCEPT
         (SELECT i.product_option_id, i.price_tzs, i.quantity FROM order_items i WHERE i.order_id = v_prev)) THEN
      IF p_idempotency_key IS NOT NULL THEN
        UPDATE idempotency_keys k SET response_body = jsonb_build_object('orderId', v_prev)
        WHERE k.user_id = p_viewer_id AND k.key = p_idempotency_key;
      END IF;
      RETURN QUERY SELECT o.id, o.number, b.id, true
                   FROM orders o JOIN payment_bills b ON b.order_id = o.id WHERE o.id = v_prev;
      RETURN;
    END IF;
    PERFORM fn__cancel_unpaid(v_prev, 'BUYER', p_viewer_id, 'REPLACED');
  END LOOP;

  -- 4. The cart lines, locked with their options.
  PERFORM 1 FROM cart_items c
  JOIN product_options o ON o.id = c.product_option_id
  JOIN products p ON p.id = o.product_id
  WHERE c.user_id = p_viewer_id AND p.seller_id = p_seller_id
  ORDER BY o.id
  FOR UPDATE OF c, o;
  GET DIAGNOSTICS v_lines = ROW_COUNT;
  IF v_lines = 0 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'CART_EMPTY';
  END IF;
  IF EXISTS (SELECT 1 FROM fn__cart_lines(p_viewer_id, p_seller_id) l WHERE cardinality(l.flags) > 0) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'CART_CHANGED';
  END IF;
  IF p_fulfilment = 'PICKUP' AND (NOT s.offers_pickup OR EXISTS (
       SELECT 1 FROM fn__cart_lines(p_viewer_id, p_seller_id) l WHERE NOT l.pickup_allowed)) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'PICKUP_NOT_AVAILABLE';
  END IF;

  -- 5. Stock held, the order, its items, the bill.
  UPDATE product_options o SET reserved = o.reserved + c.quantity
  FROM cart_items c JOIN product_options x ON x.id = c.product_option_id JOIN products p ON p.id = x.product_id
  WHERE c.user_id = p_viewer_id AND p.seller_id = p_seller_id AND o.id = c.product_option_id
    AND o.stock - o.reserved >= c.quantity;
  GET DIAGNOSTICS v_done = ROW_COUNT;
  IF v_done <> v_lines THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'CART_CHANGED';
  END IF;

  SELECT sum(l.price_tzs * l.quantity)::bigint INTO v_items FROM fn__cart_lines(p_viewer_id, p_seller_id) l;
  v_fee := CASE WHEN p_fulfilment = 'DELIVERY' THEN s.delivery_fee_tzs ELSE 0 END;

  INSERT INTO orders (buyer_id, seller_id, fulfilment, items_tzs, delivery_tzs, total_tzs, address, phone, note, payment_due_at)
  VALUES (p_viewer_id, p_seller_id, p_fulfilment, v_items, v_fee, v_items + v_fee, v_addr, p_phone, v_note, v_due)
  RETURNING id, orders.number INTO v_order, v_number;

  INSERT INTO order_items (order_id, product_id, product_option_id, name, option_label, cover, price_tzs, quantity, position)
  SELECT v_order, l.product_id, l.product_option_id, l.name, l.option_label, l.cover, l.price_tzs, l.quantity,
         (row_number() OVER (ORDER BY l.added_at, l.product_option_id) - 1)::smallint
  FROM fn__cart_lines(p_viewer_id, p_seller_id) l;

  PERFORM fn__order_event(v_order, 'ORDER', 'AWAITING_PAYMENT', 'BUYER', p_viewer_id);

  INSERT INTO payment_bills (order_id, reference, amount_tzs, merchant_code, expires_at)
  VALUES (v_order, 'KDL-' || v_number, v_items + v_fee, s.lipa_code, v_due + INTERVAL '10 minutes')
  RETURNING id INTO v_bill;

  IF p_idempotency_key IS NOT NULL THEN
    UPDATE idempotency_keys k SET response_body = jsonb_build_object('orderId', v_order)
    WHERE k.user_id = p_viewer_id AND k.key = p_idempotency_key;
  END IF;

  RETURN QUERY SELECT v_order, v_number, v_bill, false;
END $$;
