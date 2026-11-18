-- POST /sellers/applications (BR-SH-02, D-17, NFR-11; Kidili K6a, K6a.2). Apply to sell: the shop's
-- name (2–60), what it sells (≤ 300), its category and region, the mobile-money network and number
-- the payouts go to (in the applicant's own name), the name on their ID, their NIDA number — sealed
-- by the API before it gets here, with its last four digits — a photo of the ID (an upload with
-- purpose SELLER_ID, processed privately; the API enqueues it after commit), acceptance of the
-- seller rules, and the Lipa merchant account the API signed in to (its code, display name and
-- TIN; the name and NIDA number come from that account when it has them). One application waits at
-- a time (JA409 APPLICATION_PENDING); a seller does not apply again (JA409 ALREADY_SELLER). A
-- rejected applicant may. A Lipa account already behind someone else's shop or waiting application
-- is refused (JA409 MERCHANT_IN_USE).
CREATE OR REPLACE FUNCTION fn_submit_seller_application(
  p_viewer_id      uuid,
  p_shop_name      text,
  p_category       shop_category,
  p_about          text,
  p_region         text,
  p_payout_network payout_network,
  p_payout_msisdn  text,
  p_legal_name     text,
  p_nida_enc       bytea,
  p_nida_last4     text,
  p_id_media_id    uuid,
  p_rules_accepted boolean,
  p_lipa_code      text,
  p_lipa_name      text,
  p_lipa_tin       text)
RETURNS TABLE (application_id uuid, status seller_application_status, media_to_process uuid[])
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  m            media_assets%ROWTYPE;
  v_id         uuid;
  v_constraint text;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM 1 FROM users u WHERE u.id = p_viewer_id FOR UPDATE;
  PERFORM fn_check_seller_merchant(p_viewer_id, p_lipa_code);

  IF NOT COALESCE(p_rules_accepted, false) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA422', MESSAGE = 'RULES_NOT_ACCEPTED';
  END IF;
  IF length(btrim(COALESCE(p_shop_name, ''))) NOT BETWEEN 2 AND 60 OR length(btrim(COALESCE(p_region, ''))) NOT BETWEEN 2 AND 40
     OR length(btrim(COALESCE(p_legal_name, ''))) NOT BETWEEN 3 AND 100 OR length(btrim(p_about)) > 300
     OR p_payout_msisdn !~ '^\+255[67][0-9]{8}$' OR p_nida_last4 !~ '^[0-9]{4}$' OR p_nida_enc IS NULL
     OR length(btrim(p_lipa_name)) > 100 OR length(btrim(p_lipa_tin)) > 20 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'APPLICATION_INVALID';
  END IF;

  SELECT * INTO m FROM media_assets a WHERE a.id = p_id_media_id FOR UPDATE;
  IF NOT FOUND OR m.owner_id <> p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'MEDIA_NOT_FOUND';
  END IF;
  IF m.purpose <> 'SELLER_ID' OR m.status <> 'PENDING_UPLOAD'
     OR EXISTS (SELECT 1 FROM seller_applications a WHERE a.id_media_id = p_id_media_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'MEDIA_NOT_ATTACHABLE';
  END IF;

  BEGIN
    INSERT INTO seller_applications (user_id, shop_name, category, about, region, payout_network, payout_msisdn,
                                     legal_name, nida_enc, nida_last4, id_media_id, rules_accepted_at,
                                     lipa_code, lipa_name, lipa_tin, lipa_verified_at)
    VALUES (p_viewer_id, btrim(p_shop_name), p_category, NULLIF(btrim(p_about), ''), btrim(p_region), p_payout_network,
            p_payout_msisdn, btrim(p_legal_name), p_nida_enc, p_nida_last4, p_id_media_id, now(),
            p_lipa_code, NULLIF(btrim(p_lipa_name), ''), NULLIF(btrim(p_lipa_tin), ''), now())
    RETURNING id INTO v_id;
  EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
    IF v_constraint = 'seller_applications_one_pending_lipa' THEN
      -- Someone else sent an application with this Lipa account a moment ago.
      RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'MERCHANT_IN_USE';
    END IF;
    RAISE;
  END;
  UPDATE media_assets a SET status = 'UPLOADED', uploaded_at = now() WHERE a.id = p_id_media_id;

  RETURN QUERY SELECT v_id, 'PENDING'::seller_application_status, ARRAY[p_id_media_id];
END $$;
