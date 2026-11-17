-- POST /products/:id/pause · /resume (BR-SH-04, My shop): the seller takes a product off sale for
-- now, or puts it back. Allowed while the shop is suspended (it is off sale anyway). Pausing a paused
-- product, or resuming an active one, changes nothing. Deleted or someone else's: JA404.
CREATE OR REPLACE FUNCTION fn_set_product_paused(p_viewer_id uuid, p_product_id uuid, p_paused boolean)
RETURNS TABLE (product_id uuid, status product_status)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_selling(p_viewer_id, false);

  UPDATE products p SET status = CASE WHEN p_paused THEN 'PAUSED' ELSE 'ACTIVE' END::product_status
  WHERE p.id = p_product_id AND p.seller_id = p_viewer_id AND p.status <> 'DELETED';
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'PRODUCT_NOT_FOUND';
  END IF;

  RETURN QUERY SELECT p.id, p.status FROM products p WHERE p.id = p_product_id;
END $$;
