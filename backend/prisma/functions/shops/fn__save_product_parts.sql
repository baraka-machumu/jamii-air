-- Photos and options of a product, for fn_create_product and fn_update_product (BR-SH-04).
-- p_media_ids, 1–10 distinct, in order: each one already this product's photo (kept), or the
-- viewer's own fresh upload with purpose PRODUCT (attached and sent to processing). A photo left out
-- is deleted. Someone else's upload is JA404 MEDIA_NOT_FOUND; anything else JA400
-- MEDIA_NOT_ATTACHABLE; no photo or more than ten, JA400 PRODUCT_INVALID.
-- p_options: [{ "id"?: uuid, "label": text | null, "stock": 0–100000 }], 1–20. One option with no
-- label = a product without choices; otherwise every label is 1–40 characters and unique ignoring
-- case. An id keeps that option (so carts and orders that name it follow it); an option left out is
-- removed, not deleted. Anything else is JA400 PRODUCT_OPTIONS_INVALID.
-- Returns the uploads to process.
CREATE OR REPLACE FUNCTION fn__save_product_parts(
  p_viewer_id uuid, p_product_id uuid, p_media_ids uuid[], p_options jsonb)
RETURNS uuid[]
LANGUAGE plpgsql VOLATILE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_media   uuid[] := COALESCE(p_media_ids, '{}');
  v_new     uuid[] := '{}';
  v_gone    uuid[];
  v_m       record;
  v_opt     jsonb;
  v_count   int;
  v_label   text;
  v_stock   int;
  v_pos     int := 0;
BEGIN
  -- Photos.
  IF cardinality(v_media) NOT BETWEEN 1 AND 10 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'PRODUCT_INVALID';
  ELSIF (SELECT count(DISTINCT x) FROM unnest(v_media) x) <> cardinality(v_media) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'MEDIA_NOT_ATTACHABLE';
  END IF;
  FOR v_m IN
    SELECT m.id, m.owner_id, m.purpose, m.status, m.kind, pm.product_id
    FROM media_assets m LEFT JOIN product_media pm ON pm.media_id = m.id
    WHERE m.id = ANY (v_media) ORDER BY m.id FOR UPDATE OF m
  LOOP
    IF v_m.owner_id <> p_viewer_id THEN
      RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'MEDIA_NOT_FOUND';
    ELSIF v_m.product_id IS NOT NULL THEN
      IF v_m.product_id <> p_product_id OR v_m.status = 'DELETED' THEN
        RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'MEDIA_NOT_ATTACHABLE';
      END IF;
    ELSIF v_m.purpose <> 'PRODUCT' OR v_m.status <> 'PENDING_UPLOAD' OR v_m.kind <> 'IMAGE' THEN
      RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'MEDIA_NOT_ATTACHABLE';
    ELSE
      v_new := v_new || v_m.id;
    END IF;
  END LOOP;
  IF (SELECT count(*) FROM media_assets m WHERE m.id = ANY (v_media)) <> cardinality(v_media) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'MEDIA_NOT_FOUND';
  END IF;

  SELECT array_agg(pm.media_id) INTO v_gone FROM product_media pm
  WHERE pm.product_id = p_product_id AND NOT (pm.media_id = ANY (v_media));
  DELETE FROM product_media pm WHERE pm.product_id = p_product_id;
  INSERT INTO product_media (product_id, media_id, position)
  SELECT p_product_id, t.media_id, (t.ord - 1)::smallint FROM unnest(v_media) WITH ORDINALITY AS t(media_id, ord);
  IF v_gone IS NOT NULL THEN
    PERFORM fn__queue_media_deletion(v_gone);
  END IF;
  UPDATE media_assets m SET status = 'UPLOADED', uploaded_at = now() WHERE m.id = ANY (v_new);

  -- Options.
  IF jsonb_typeof(p_options) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'PRODUCT_OPTIONS_INVALID';
  END IF;
  v_count := jsonb_array_length(p_options);
  IF v_count NOT BETWEEN 1 AND 20
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_options) o
                WHERE jsonb_typeof(o) <> 'object'
                   OR CASE WHEN jsonb_typeof(o->'stock') = 'number'
                           THEN (o->>'stock')::numeric NOT BETWEEN 0 AND 100000 OR (o->>'stock')::numeric % 1 <> 0
                           ELSE true END
                   OR (o ? 'id' AND jsonb_typeof(o->'id') <> 'null'
                       AND NOT EXISTS (SELECT 1 FROM product_options x
                                       WHERE x.id::text = o->>'id' AND x.product_id = p_product_id
                                         AND x.removed_at IS NULL)))
     OR (v_count > 1 AND EXISTS (SELECT 1 FROM jsonb_array_elements(p_options) o
                                 WHERE length(btrim(COALESCE(o->>'label', ''))) NOT BETWEEN 1 AND 40))
     OR (v_count = 1 AND length(btrim(COALESCE(p_options->0->>'label', ''))) > 40)
     OR (SELECT count(DISTINCT lower(btrim(o->>'label'))) FROM jsonb_array_elements(p_options) o) <>
        (SELECT count(o->>'label') FROM jsonb_array_elements(p_options) o)
     OR (SELECT count(DISTINCT o->>'id') FROM jsonb_array_elements(p_options) o) <>
        (SELECT count(o->>'id') FROM jsonb_array_elements(p_options) o) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'PRODUCT_OPTIONS_INVALID';
  END IF;

  -- Everything is removed first, then what was sent comes back, so two options may swap labels.
  UPDATE product_options x SET removed_at = now() WHERE x.product_id = p_product_id AND x.removed_at IS NULL;
  FOR v_opt IN SELECT o FROM jsonb_array_elements(p_options) o LOOP
    v_label := NULLIF(btrim(v_opt->>'label'), '');
    v_stock := (v_opt->>'stock')::int;
    IF v_opt->>'id' IS NOT NULL THEN
      UPDATE product_options x SET label = v_label, stock = GREATEST(v_stock, x.reserved), position = v_pos, removed_at = NULL
      WHERE x.id = (v_opt->>'id')::uuid;
    ELSE
      INSERT INTO product_options (product_id, label, stock, position) VALUES (p_product_id, v_label, v_stock, v_pos);
    END IF;
    v_pos := v_pos + 1;
  END LOOP;

  RETURN v_new;
END $$;
