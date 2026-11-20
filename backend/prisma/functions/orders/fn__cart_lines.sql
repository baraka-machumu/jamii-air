-- A buyer's cart lines, for one shop or all (design §4.1; BR-SH-07): the current price and how many
-- they can still take, and what changed since the line was added — nothing is changed silently.
-- Flags: NOT_ON_SALE (paused, hidden, deleted, option removed, shop suspended, a block),
-- OUT_OF_STOCK, NOT_ENOUGH_STOCK (fewer left than wanted), PRICE_CHANGED (the price is not the one
-- the buyer last saw; setting the quantity again accepts it). Stock the buyer's own unpaid order
-- holds counts as theirs, so going back to the cart while paying does not flag their own hold.
CREATE OR REPLACE FUNCTION fn__cart_lines(p_viewer_id uuid, p_seller_id uuid)
RETURNS TABLE (
  seller_id uuid, product_option_id uuid, product_id uuid, name varchar, option_label varchar,
  cover jsonb, price_tzs bigint, added_price_tzs bigint, quantity int, stock_left int,
  pickup_allowed boolean, flags text[], added_at timestamptz)
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  SELECT p.seller_id, o.id, p.id, p.name, o.label, fn__product_cover(p.id), p.price_tzs,
         c.added_price_tzs, c.quantity::int, l.n, p.pickup_allowed,
         array_remove(ARRAY[
           CASE WHEN o.removed_at IS NOT NULL OR NOT fn__product_on_sale(p_viewer_id, p.id) THEN 'NOT_ON_SALE' END,
           CASE WHEN l.n <= 0 THEN 'OUT_OF_STOCK' END,
           CASE WHEN l.n > 0 AND l.n < c.quantity THEN 'NOT_ENOUGH_STOCK' END,
           CASE WHEN p.price_tzs <> c.added_price_tzs THEN 'PRICE_CHANGED' END], NULL),
         c.added_at
  FROM cart_items c
  JOIN product_options o ON o.id = c.product_option_id
  JOIN products p ON p.id = o.product_id
  CROSS JOIN LATERAL (
    SELECT o.stock - o.reserved + COALESCE((
             SELECT sum(i.quantity)::int FROM order_items i JOIN orders d ON d.id = i.order_id
             WHERE i.product_option_id = o.id AND d.buyer_id = p_viewer_id AND d.status = 'AWAITING_PAYMENT'), 0) AS n
  ) l
  WHERE c.user_id = p_viewer_id AND (p_seller_id IS NULL OR p.seller_id = p_seller_id)
$$;
