-- DELETE /cart?sellerId= (design §4.2): empties one shop's group from the buyer's cart.
CREATE OR REPLACE FUNCTION fn_clear_cart_shop(p_viewer_id uuid, p_seller_id uuid)
RETURNS TABLE (removed int)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_n int;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  DELETE FROM cart_items c USING product_options o, products p
  WHERE c.user_id = p_viewer_id AND o.id = c.product_option_id AND p.id = o.product_id
    AND p.seller_id = p_seller_id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN QUERY SELECT v_n;
END $$;
