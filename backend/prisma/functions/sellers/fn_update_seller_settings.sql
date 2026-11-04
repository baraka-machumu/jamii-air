-- PATCH /me/seller (App Flow §16.9 steps 2–3, My shop; Q-K5): an approved seller sets their one
-- delivery fee per shop order (whole shillings, 0–1,000,000) and whether they offer pick-up. Only
-- the keys present change. Not a seller: JA403 NOT_A_SELLER.
CREATE OR REPLACE FUNCTION fn_update_seller_settings(p_viewer_id uuid, p_patch jsonb)
RETURNS TABLE (delivery_fee_tzs bigint, offers_pickup boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_fee bigint;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  IF p_patch ? 'deliveryFeeTzs' THEN
    v_fee := (p_patch->>'deliveryFeeTzs')::bigint;
    IF v_fee IS NULL OR v_fee NOT BETWEEN 0 AND 1000000 THEN
      RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'DELIVERY_FEE_INVALID';
    END IF;
  END IF;

  UPDATE sellers s SET
    delivery_fee_tzs = CASE WHEN p_patch ? 'deliveryFeeTzs' THEN v_fee ELSE s.delivery_fee_tzs END,
    offers_pickup    = CASE WHEN p_patch ? 'offersPickup' THEN (p_patch->>'offersPickup')::boolean ELSE s.offers_pickup END
  WHERE s.user_id = p_viewer_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA403', MESSAGE = 'NOT_A_SELLER';
  END IF;

  RETURN QUERY SELECT s.delivery_fee_tzs, s.offers_pickup FROM sellers s WHERE s.user_id = p_viewer_id;
END $$;
