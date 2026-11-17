-- DELETE /products/:id (BR-SH-04): gone from Shops and My shop. The row stays, DELETED, for orders
-- that name it (K6c); its photos are deleted now. Allowed while the shop is suspended. Already
-- deleted or someone else's: JA404 PRODUCT_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn_delete_product(p_viewer_id uuid, p_product_id uuid)
RETURNS TABLE (product_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_media uuid[];
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_selling(p_viewer_id, false);

  UPDATE products p SET status = 'DELETED', deleted_at = now()
  WHERE p.id = p_product_id AND p.seller_id = p_viewer_id AND p.status <> 'DELETED';
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'PRODUCT_NOT_FOUND';
  END IF;

  SELECT array_agg(pm.media_id) INTO v_media FROM product_media pm WHERE pm.product_id = p_product_id;
  IF v_media IS NOT NULL THEN
    PERFORM fn__queue_media_deletion(v_media);
  END IF;

  RETURN QUERY SELECT p_product_id;
END $$;
