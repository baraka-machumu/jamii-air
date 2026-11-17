-- A product's photos in order, the shape room posts use (fn__room_post_media): feedKey, thumbKey,
-- blurhash and size. p_ready_only: only photos that finished processing (what a buyer sees);
-- otherwise every photo with its status, for the seller's own screens. Null when none.
CREATE OR REPLACE FUNCTION fn__product_media(p_product_id uuid, p_ready_only boolean)
RETURNS jsonb
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_agg(jsonb_build_object(
           'id', ma.id, 'status', ma.status, 'blurhash', ma.blurhash,
           'feedKey', fv.object_key, 'thumbKey', tv.object_key,
           'width', fv.width, 'height', fv.height)
           ORDER BY pm.position)
  FROM product_media pm
  JOIN media_assets ma ON ma.id = pm.media_id
  LEFT JOIN media_variants fv ON fv.media_id = ma.id AND fv.variant = 'FEED'
  LEFT JOIN media_variants tv ON tv.media_id = ma.id AND tv.variant = 'THUMB'
  WHERE pm.product_id = p_product_id AND (NOT p_ready_only OR ma.status = 'READY')
$$;
