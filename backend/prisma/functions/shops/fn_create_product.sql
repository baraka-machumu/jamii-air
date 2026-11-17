-- POST /products (BR-SH-04, App Flow §16.9 step 2, New product). Only an approved seller whose shop
-- is not suspended (fn__assert_selling). Name 2–80, a category, price 100–100,000,000 TSh in whole
-- shillings, description ≤ 2000 (optional), pick-up allowed or not, 1–10 photos (uploads with
-- purpose PRODUCT) and 1–20 options with stock (fn__save_product_parts). On sale at once: Shops
-- lists it as soon as its first photo is processed (fn__product_on_sale). JA400 PRODUCT_INVALID for
-- a field out of range.
--
-- Idempotency-Key: a repeat with the same key and request hash returns the original product
-- (replayed = true, nothing to process); the same key with a different request is JA409.
CREATE OR REPLACE FUNCTION fn_create_product(
  p_viewer_id       uuid,
  p_name            text,
  p_category        shop_category,
  p_description     text,
  p_price_tzs       bigint,
  p_pickup_allowed  boolean,
  p_media_ids       uuid[],
  p_options         jsonb,
  p_idempotency_key text,
  p_request_hash    text)
RETURNS TABLE (product_id uuid, media_to_process uuid[], replayed boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c_route  constant text := 'POST /products';
  v_replay jsonb;
  v_id     uuid;
  v_name   text := btrim(p_name);
  v_desc   text := NULLIF(btrim(p_description), '');
  v_media  uuid[];
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_selling(p_viewer_id, true);

  IF p_idempotency_key IS NOT NULL THEN
    v_replay := fn__claim_idempotency_key(p_viewer_id, p_idempotency_key, c_route, p_request_hash);
    IF v_replay IS NOT NULL THEN
      RETURN QUERY SELECT (v_replay->>'productId')::uuid, '{}'::uuid[], true;
      RETURN;
    END IF;
  END IF;

  IF length(v_name) IS NULL OR length(v_name) NOT BETWEEN 2 AND 80 OR p_category IS NULL
     OR length(v_desc) > 2000 OR p_price_tzs IS NULL OR p_price_tzs NOT BETWEEN 100 AND 100000000
     OR p_pickup_allowed IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'PRODUCT_INVALID';
  END IF;

  INSERT INTO products (seller_id, name, category, description, price_tzs, pickup_allowed)
  VALUES (p_viewer_id, v_name, p_category, v_desc, p_price_tzs, p_pickup_allowed)
  RETURNING id INTO v_id;
  v_media := fn__save_product_parts(p_viewer_id, v_id, p_media_ids, p_options);

  IF p_idempotency_key IS NOT NULL THEN
    UPDATE idempotency_keys k SET response_body = jsonb_build_object('productId', v_id)
    WHERE k.user_id = p_viewer_id AND k.key = p_idempotency_key;
  END IF;

  RETURN QUERY SELECT v_id, v_media, false;
END $$;
