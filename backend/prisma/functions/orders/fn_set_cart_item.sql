-- PUT /cart/items/:optionId · DELETE /cart/items/:optionId (BR-SH-07, design §4.1): sets how many of
-- a product option are in the buyer's cart, 1–99; 0 removes the line. Setting a quantity also
-- records the current price as the one the buyer saw, which clears a PRICE_CHANGED flag. Only an
-- option on sale (JA404 PRODUCT_NOT_FOUND), never your own shop's (JA400 OWN_PRODUCT), no more than
-- the stock left (JA409 NOT_ENOUGH_STOCK), at most p_max_lines lines (JA409 CART_FULL).
CREATE OR REPLACE FUNCTION fn_set_cart_item(
  p_viewer_id  uuid,
  p_option_id  uuid,
  p_quantity   int,
  p_max_lines  int DEFAULT 50)
RETURNS TABLE (product_option_id uuid, quantity int, line_count int)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_seller uuid;
  v_price  bigint;
  v_left   int;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  IF p_quantity IS NULL OR p_quantity NOT BETWEEN 0 AND 99 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'CART_QUANTITY_INVALID';
  END IF;

  IF p_quantity = 0 THEN
    DELETE FROM cart_items c WHERE c.user_id = p_viewer_id AND c.product_option_id = p_option_id;
  ELSE
    SELECT p.seller_id, p.price_tzs INTO v_seller, v_price
    FROM product_options o JOIN products p ON p.id = o.product_id
    WHERE o.id = p_option_id AND o.removed_at IS NULL AND fn__product_on_sale(p_viewer_id, p.id);
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'PRODUCT_NOT_FOUND';
    ELSIF v_seller = p_viewer_id THEN
      RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'OWN_PRODUCT';
    END IF;

    SELECT o.stock - o.reserved + COALESCE((
             SELECT sum(i.quantity)::int FROM order_items i JOIN orders d ON d.id = i.order_id
             WHERE i.product_option_id = o.id AND d.buyer_id = p_viewer_id AND d.status = 'AWAITING_PAYMENT'), 0)
    INTO v_left FROM product_options o WHERE o.id = p_option_id;
    IF v_left < p_quantity THEN
      RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'NOT_ENOUGH_STOCK';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM cart_items c WHERE c.user_id = p_viewer_id AND c.product_option_id = p_option_id)
       AND (SELECT count(*) FROM cart_items c WHERE c.user_id = p_viewer_id) >= p_max_lines THEN
      RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'CART_FULL';
    END IF;

    INSERT INTO cart_items AS c (user_id, product_option_id, quantity, added_price_tzs)
    VALUES (p_viewer_id, p_option_id, p_quantity, v_price)
    ON CONFLICT (user_id, product_option_id)
    DO UPDATE SET quantity = EXCLUDED.quantity, added_price_tzs = EXCLUDED.added_price_tzs, updated_at = now();
  END IF;

  RETURN QUERY
  SELECT p_option_id, p_quantity, (SELECT count(*)::int FROM cart_items c WHERE c.user_id = p_viewer_id);
END $$;
