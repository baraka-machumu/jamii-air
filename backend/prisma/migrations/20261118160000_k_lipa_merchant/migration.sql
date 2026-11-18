-- Increment K, stage K6a.2 2026-11-18 (BR-SH-02, D-17, NFR-11, Schema §29): Apply to sell starts by
-- signing in to the applicant's Lipa merchant account. The API checks the Lipa code and password
-- with the Lipa merchant system and never keeps the password; the name and the NIDA number then
-- come from that account. An application keeps the Lipa code, its display name and TIN; an
-- approved seller keeps the Lipa code. One Lipa account belongs to one Kidili shop.
-- AlterTable
ALTER TABLE "seller_applications" ADD COLUMN     "lipa_code" VARCHAR(20),
ADD COLUMN     "lipa_name" VARCHAR(100),
ADD COLUMN     "lipa_tin" VARCHAR(20),
ADD COLUMN     "lipa_verified_at" TIMESTAMPTZ;

-- AlterTable
ALTER TABLE "sellers" ADD COLUMN     "lipa_code" VARCHAR(20);

-- CreateIndex
CREATE UNIQUE INDEX "sellers_lipa_code_key" ON "sellers"("lipa_code");

-- ───────────── Constraints, indexes (Schema §5, §9; raw SQL) ─────────────

-- A Lipa code is digits. Applications sent before K6a.2 have none; a checked one has its time.
ALTER TABLE seller_applications ADD CONSTRAINT seller_applications_lipa_code CHECK (lipa_code IS NULL OR lipa_code ~ '^[0-9]{3,20}$');
ALTER TABLE seller_applications ADD CONSTRAINT seller_applications_lipa_checked CHECK ((lipa_code IS NULL) = (lipa_verified_at IS NULL));
-- NFR-11: a rejected application keeps the Lipa code and name (the history), not the TIN.
ALTER TABLE seller_applications ADD CONSTRAINT seller_applications_rejected_forgets_tin CHECK (status <> 'REJECTED' OR lipa_tin IS NULL);
ALTER TABLE sellers ADD CONSTRAINT sellers_lipa_code CHECK (lipa_code IS NULL OR lipa_code ~ '^[0-9]{3,20}$');
-- One Lipa account, one shop: two people never wait on the same Lipa code at once (an approved
-- one is unique in sellers).
CREATE UNIQUE INDEX seller_applications_one_pending_lipa ON seller_applications (lipa_code) WHERE status = 'PENDING';

-- New parameters and columns change these functions' signatures: drop the old versions first (the
-- grants block below puts EXECUTE back).
DROP FUNCTION fn_submit_seller_application(uuid, text, shop_category, text, text, payout_network, text, text, bytea, text, uuid, boolean);
DROP FUNCTION fn_admin_get_seller_application(uuid, uuid);

-- @function admin/fn_admin_decide_seller_application.sql
-- POST /admin/seller-applications/:id/approve · /reject (BR-SH-03, D-17, NFR-11; Kidili K6a). Only a
-- PENDING application (JA409 INVALID_STATE). Approve: the applicant becomes a seller with the shop,
-- payout number and Lipa merchant account (K6a.2) they applied with; the NIDA number and ID photo
-- are kept while they sell. Reject: the note is the reason the applicant sees (required, as for
-- every admin action), and the NIDA number, the ID photo and the Lipa TIN are deleted at once. Either way the applicant gets an Activity row
-- and a push (notification_id: the API queues it), and moderation_actions records it.
CREATE OR REPLACE FUNCTION fn_admin_decide_seller_application(
  p_admin_id uuid, p_application_id uuid, p_approve boolean, p_note text)
RETURNS TABLE (application_id uuid, status seller_application_status, user_id uuid, notification_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  a       seller_applications%ROWTYPE;
  v_notif uuid;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  PERFORM fn__require_note(p_note);

  SELECT * INTO a FROM seller_applications x WHERE x.id = p_application_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'APPLICATION_NOT_FOUND';
  ELSIF a.status <> 'PENDING' THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;

  IF p_approve THEN
    UPDATE seller_applications x SET status = 'APPROVED', reviewed_by_id = p_admin_id, reviewed_at = now()
    WHERE x.id = p_application_id;
    INSERT INTO sellers (user_id, application_id, shop_name, category, region, payout_network, payout_msisdn, lipa_code)
    VALUES (a.user_id, a.id, a.shop_name, a.category, a.region, a.payout_network, a.payout_msisdn, a.lipa_code);
  ELSE
    IF a.id_media_id IS NOT NULL THEN
      PERFORM fn__queue_media_deletion(ARRAY[a.id_media_id]);
    END IF;
    UPDATE seller_applications x SET status = 'REJECTED', reason = btrim(p_note), reviewed_by_id = p_admin_id,
           reviewed_at = now(), nida_enc = NULL, id_media_id = NULL, lipa_tin = NULL
    WHERE x.id = p_application_id;
  END IF;

  INSERT INTO notifications (recipient_id, actor_id, type)
  VALUES (a.user_id, a.user_id, CASE WHEN p_approve THEN 'SELLER_APPROVED' ELSE 'SELLER_REJECTED' END::notification_type)
  RETURNING id INTO v_notif;
  INSERT INTO moderation_actions (admin_id, action, target_user_id, note)
  VALUES (p_admin_id, CASE WHEN p_approve THEN 'APPROVE_SELLER' ELSE 'REJECT_SELLER' END::moderation_action_type,
          a.user_id, btrim(p_note));

  RETURN QUERY SELECT p_application_id, CASE WHEN p_approve THEN 'APPROVED' ELSE 'REJECTED' END::seller_application_status,
                      a.user_id, v_notif;
END $$;
-- @end-function

-- @function admin/fn_admin_get_seller_application.sql
-- GET /admin/seller-applications/:id (App Flow §16.11, the detail panel): the shop, the payout
-- network and number, the name on the ID and the NIDA number **masked** (its last four digits;
-- the sealed number never leaves the database through here), whether there is an ID photo (shown
-- only through fn_admin_get_seller_id_photo), the Lipa merchant account the API signed in to (its
-- code, display name, TIN and when; none for applications sent before K6a.2), the applicant's
-- account, the decision so far, the seller's state once approved, and the applicant's earlier
-- applications.
CREATE OR REPLACE FUNCTION fn_admin_get_seller_application(p_admin_id uuid, p_application_id uuid)
RETURNS TABLE (
  application_id uuid, status seller_application_status, shop_name varchar, category shop_category, about varchar,
  region varchar, payout_network payout_network, payout_msisdn varchar, legal_name varchar, nida_last4 char(4),
  has_id_photo boolean, lipa_code varchar, lipa_name varchar, lipa_tin varchar, lipa_verified_at timestamptz,
  created_at timestamptz, reviewed_at timestamptz, reviewed_by_name varchar, reason varchar,
  user_id uuid, username citext, display_name varchar, avatar_key text, user_status user_status,
  account_created_at timestamptz, post_count int, follower_count int, reports_against int,
  seller_suspended_at timestamptz, seller_suspended_reason varchar, earlier jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  IF NOT EXISTS (SELECT 1 FROM seller_applications a WHERE a.id = p_application_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'APPLICATION_NOT_FOUND';
  END IF;

  RETURN QUERY
  SELECT a.id, a.status, a.shop_name, a.category, a.about, a.region, a.payout_network, a.payout_msisdn, a.legal_name,
         a.nida_last4, a.id_media_id IS NOT NULL, a.lipa_code, a.lipa_name, a.lipa_tin, a.lipa_verified_at, a.created_at, a.reviewed_at, adm.display_name, a.reason,
         u.id, u.username, u.display_name, av.object_key, u.status, u.created_at, u.post_count, u.follower_count,
         (SELECT count(*)::int FROM reports r WHERE r.reported_user_id = u.id),
         s.suspended_at, s.suspended_reason,
         COALESCE((SELECT jsonb_agg(jsonb_build_object('applicationId', e.id, 'status', e.status, 'shopName', e.shop_name,
                            'reason', e.reason, 'createdAt', e.created_at) ORDER BY e.created_at DESC)
                   FROM seller_applications e WHERE e.user_id = a.user_id AND e.id <> a.id), '[]'::jsonb)
  FROM seller_applications a
  JOIN users u ON u.id = a.user_id
  LEFT JOIN admin_users adm ON adm.id = a.reviewed_by_id
  LEFT JOIN sellers s ON s.application_id = a.id
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_M'
  WHERE a.id = p_application_id;
END $$;
-- @end-function

-- @function sellers/fn_check_seller_merchant.sql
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
-- @end-function

-- @function sellers/fn_submit_seller_application.sql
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
-- @end-function

-- @grants (prisma/grants.sql)
-- Runtime-role grants (Schema §9, TRD SP-05 / SR-01). Idempotent: appended to every
-- migration that adds functions. Table column grants live in the migration that adds the table.

-- Only jamii_app (and the owner) may use the schema.
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO jamii_app;

-- New functions are not executable by PUBLIC. Extension functions (citext, pg_trgm) keep
-- their PUBLIC grant: jamii_app's simple reads need the citext operators.
ALTER DEFAULT PRIVILEGES FOR ROLE jamii_owner IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- fn_*: EXECUTE for jamii_app. fn__* (internal helpers): nobody but the owner.
DO $$
DECLARE
  f record;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure AS sig, p.proname
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname LIKE 'fn\_%'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f.sig);
    IF f.proname LIKE 'fn\_\_%' THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM jamii_app', f.sig);
    ELSE
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO jamii_app', f.sig);
    END IF;
  END LOOP;
END $$;
-- @end-grants
