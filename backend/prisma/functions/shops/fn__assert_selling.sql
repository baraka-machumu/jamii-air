-- The viewer's shop, for anything that lists or changes products (BR-SH-04, D-17): not a seller is
-- JA403 NOT_A_SELLER. With p_must_be_open, a shop Kidili has suspended is JA403 SELLER_SUSPENDED:
-- a suspended seller cannot list or edit, but may still pause or delete what they have.
CREATE OR REPLACE FUNCTION fn__assert_selling(p_viewer_id uuid, p_must_be_open boolean)
RETURNS sellers
LANGUAGE plpgsql STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  s sellers%ROWTYPE;
BEGIN
  SELECT x.* INTO s FROM sellers x WHERE x.user_id = p_viewer_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA403', MESSAGE = 'NOT_A_SELLER';
  ELSIF p_must_be_open AND s.suspended_at IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA403', MESSAGE = 'SELLER_SUSPENDED';
  END IF;
  RETURN s;
END $$;
