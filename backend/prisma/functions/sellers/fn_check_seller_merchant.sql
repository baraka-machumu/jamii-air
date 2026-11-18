-- POST /sellers/merchant-check (BR-SH-02, D-17; Kidili K6a.2), and the first step of
-- fn_submit_seller_application. Before the API signs in to a Lipa merchant account for Apply to
-- sell, and again when the application is sent: the viewer can apply (JA409 ALREADY_SELLER,
-- JA409 APPLICATION_PENDING), the Lipa code is digits (JA400 APPLICATION_INVALID), and no one else
-- sells with that Lipa account or waits on an application with it (JA409 MERCHANT_IN_USE). One
-- Lipa account, one Kidili shop; the same person may apply again with it after a rejection.
CREATE OR REPLACE FUNCTION fn_check_seller_merchant(p_viewer_id uuid, p_lipa_code text)
RETURNS TABLE (lipa_code varchar)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  IF EXISTS (SELECT 1 FROM sellers s WHERE s.user_id = p_viewer_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'ALREADY_SELLER';
  END IF;
  IF EXISTS (SELECT 1 FROM seller_applications a WHERE a.user_id = p_viewer_id AND a.status = 'PENDING') THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'APPLICATION_PENDING';
  END IF;
  IF p_lipa_code IS NULL OR p_lipa_code !~ '^[0-9]{3,20}$' THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'APPLICATION_INVALID';
  END IF;
  IF EXISTS (SELECT 1 FROM sellers s WHERE s.lipa_code = p_lipa_code AND s.user_id <> p_viewer_id)
     OR EXISTS (SELECT 1 FROM seller_applications a
                WHERE a.lipa_code = p_lipa_code AND a.status = 'PENDING' AND a.user_id <> p_viewer_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'MERCHANT_IN_USE';
  END IF;

  RETURN QUERY SELECT p_lipa_code::varchar;
END $$;
