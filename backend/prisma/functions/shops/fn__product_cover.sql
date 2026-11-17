-- The first photo of a product that finished processing: its THUMB and FEED keys and blurhash, for
-- the cards in Shops, My shop and the portal. Null while none is ready; Shops lists a product only
-- once it has one (fn__product_on_sale).
CREATE OR REPLACE FUNCTION fn__product_cover(p_product_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object('thumbKey', tv.object_key, 'feedKey', fv.object_key, 'blurhash', ma.blurhash,
                            'width', fv.width, 'height', fv.height)
  FROM product_media pm
  JOIN media_assets ma ON ma.id = pm.media_id AND ma.status = 'READY'
  LEFT JOIN media_variants fv ON fv.media_id = ma.id AND fv.variant = 'FEED'
  LEFT JOIN media_variants tv ON tv.media_id = ma.id AND tv.variant = 'THUMB'
  WHERE pm.product_id = p_product_id
  ORDER BY pm.position
  LIMIT 1
$$;
