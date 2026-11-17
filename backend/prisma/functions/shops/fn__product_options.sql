-- A product's options in order, without the removed ones: id, label (null for a product with no
-- choices) and stock a buyer can still take (stock minus what payments in progress hold, K6d).
CREATE OR REPLACE FUNCTION fn__product_options(p_product_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', o.id, 'label', o.label, 'stock', o.stock - o.reserved)
                            ORDER BY o.position), '[]'::jsonb)
  FROM product_options o
  WHERE o.product_id = p_product_id AND o.removed_at IS NULL
$$;
