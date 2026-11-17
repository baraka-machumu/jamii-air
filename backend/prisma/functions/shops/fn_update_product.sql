-- PUT /products/:id (BR-SH-04, App Flow §16.9 step 3, Edit product): the whole product again, as
-- New product sends it (fn_create_product's rules). Photos kept stay, new ones are processed, the
-- ones left out are deleted; options keep their ids (fn__save_product_parts). Only the seller, with
-- a shop that is not suspended; a deleted product, or someone else's, is JA404 PRODUCT_NOT_FOUND.
-- A product an admin hid stays hidden after an edit.
CREATE OR REPLACE FUNCTION fn_update_product(
  p_viewer_id      uuid,
  p_product_id     uuid,
  p_name           text,
  p_category       shop_category,
  p_description    text,
  p_price_tzs      bigint,
  p_pickup_allowed boolean,
  p_media_ids      uuid[],
  p_options        jsonb)
RETURNS TABLE (product_id uuid, media_to_process uuid[])
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_name  text := btrim(p_name);
  v_desc  text := NULLIF(btrim(p_description), '');
  v_media uuid[];
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_selling(p_viewer_id, true);

  PERFORM 1 FROM products p WHERE p.id = p_product_id AND p.seller_id = p_viewer_id AND p.status <> 'DELETED'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'PRODUCT_NOT_FOUND';
  END IF;

  IF length(v_name) IS NULL OR length(v_name) NOT BETWEEN 2 AND 80 OR p_category IS NULL
     OR length(v_desc) > 2000 OR p_price_tzs IS NULL OR p_price_tzs NOT BETWEEN 100 AND 100000000
     OR p_pickup_allowed IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'PRODUCT_INVALID';
  END IF;

  UPDATE products p SET name = v_name, category = p_category, description = v_desc, price_tzs = p_price_tzs,
         pickup_allowed = p_pickup_allowed
  WHERE p.id = p_product_id;
  v_media := fn__save_product_parts(p_viewer_id, p_product_id, p_media_ids, p_options);

  RETURN QUERY SELECT p_product_id, v_media;
END $$;
