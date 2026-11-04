-- Increment K, stage K6a 2026-11-04 (BRS §6.3, BR-SH-02/03, D-17, NFR-11, Schema §27): sellers.
-- Apply to sell (shop, payout number in the applicant's own name, NIDA number sealed in Node, a
-- private ID photo), the admin's approval or rejection with a reason, and the approved seller with
-- one delivery fee per shop order; suspension hides a seller's products.

-- CreateEnum
CREATE TYPE "payout_network" AS ENUM ('MPESA', 'MIXX', 'AIRTEL_MONEY');

-- CreateEnum
CREATE TYPE "shop_category" AS ENUM ('FASHION', 'BEAUTY', 'PHONES', 'ELECTRONICS', 'HOME', 'FOOD', 'CRAFTS', 'BOOKS', 'KIDS', 'SPORTS', 'HEALTH', 'OTHER');

-- CreateEnum
CREATE TYPE "seller_application_status" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "seller_applications" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "user_id" UUID NOT NULL,
    "shop_name" VARCHAR(60) NOT NULL,
    "category" "shop_category" NOT NULL,
    "about" VARCHAR(300),
    "region" VARCHAR(40) NOT NULL,
    "payout_network" "payout_network" NOT NULL,
    "payout_msisdn" VARCHAR(13) NOT NULL,
    "legal_name" VARCHAR(100) NOT NULL,
    "nida_enc" BYTEA,
    "nida_last4" CHAR(4),
    "id_media_id" UUID,
    "rules_accepted_at" TIMESTAMPTZ NOT NULL,
    "status" "seller_application_status" NOT NULL DEFAULT 'PENDING',
    "reason" VARCHAR(500),
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seller_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sellers" (
    "user_id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "shop_name" VARCHAR(60) NOT NULL,
    "category" "shop_category" NOT NULL,
    "region" VARCHAR(40) NOT NULL,
    "payout_network" "payout_network" NOT NULL,
    "payout_msisdn" VARCHAR(13) NOT NULL,
    "delivery_fee_tzs" BIGINT NOT NULL DEFAULT 0,
    "offers_pickup" BOOLEAN NOT NULL DEFAULT false,
    "approved_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "suspended_at" TIMESTAMPTZ,
    "suspended_reason" VARCHAR(500),
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sellers_pkey" PRIMARY KEY ("user_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "seller_applications_id_media_id_key" ON "seller_applications"("id_media_id");

-- CreateIndex
CREATE INDEX "seller_applications_status_created_at_idx" ON "seller_applications"("status", "created_at");

-- CreateIndex
CREATE INDEX "seller_applications_user_id_created_at_idx" ON "seller_applications"("user_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "sellers_application_id_key" ON "sellers"("application_id");

-- AddForeignKey
ALTER TABLE "seller_applications" ADD CONSTRAINT "seller_applications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_applications" ADD CONSTRAINT "seller_applications_id_media_id_fkey" FOREIGN KEY ("id_media_id") REFERENCES "media_assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_applications" ADD CONSTRAINT "seller_applications_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "admin_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sellers" ADD CONSTRAINT "sellers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sellers" ADD CONSTRAINT "sellers_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "seller_applications"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ───────────── Constraints, indexes, triggers (Schema §5, §9; raw SQL) ─────────────

-- BR-SH-02: what an application carries. The NIDA number itself is never stored in the clear.
ALTER TABLE seller_applications ADD CONSTRAINT seller_applications_shop_name_len CHECK (length(btrim(shop_name)) BETWEEN 2 AND 60);
ALTER TABLE seller_applications ADD CONSTRAINT seller_applications_region_len CHECK (length(btrim(region)) BETWEEN 2 AND 40);
ALTER TABLE seller_applications ADD CONSTRAINT seller_applications_legal_name_len CHECK (length(btrim(legal_name)) BETWEEN 3 AND 100);
ALTER TABLE seller_applications ADD CONSTRAINT seller_applications_msisdn CHECK (payout_msisdn ~ '^\+255[67][0-9]{8}$');
ALTER TABLE seller_applications ADD CONSTRAINT seller_applications_nida_last4 CHECK (nida_last4 IS NULL OR nida_last4 ~ '^[0-9]{4}$');
-- A rejection carries its reason; a pending application has no reviewer yet.
ALTER TABLE seller_applications ADD CONSTRAINT seller_applications_reviewed CHECK (
  (status = 'PENDING' AND reviewed_at IS NULL) OR (status <> 'PENDING' AND reviewed_at IS NOT NULL));
ALTER TABLE seller_applications ADD CONSTRAINT seller_applications_reason CHECK (status <> 'REJECTED' OR reason IS NOT NULL);
-- NFR-11: a rejected application keeps neither the NIDA number nor the ID photo.
ALTER TABLE seller_applications ADD CONSTRAINT seller_applications_rejected_forgets CHECK (
  status <> 'REJECTED' OR (nida_enc IS NULL AND id_media_id IS NULL));
CREATE UNIQUE INDEX seller_applications_one_pending ON seller_applications (user_id) WHERE status = 'PENDING';

ALTER TABLE sellers ADD CONSTRAINT sellers_shop_name_len CHECK (length(btrim(shop_name)) BETWEEN 2 AND 60);
ALTER TABLE sellers ADD CONSTRAINT sellers_msisdn CHECK (payout_msisdn ~ '^\+255[67][0-9]{8}$');
-- One delivery fee per shop order (Q-K5), whole shillings (BR-SH-16), at most TSh 1,000,000.
ALTER TABLE sellers ADD CONSTRAINT sellers_delivery_fee CHECK (delivery_fee_tzs BETWEEN 0 AND 1000000);
ALTER TABLE sellers ADD CONSTRAINT sellers_suspended_reason CHECK ((suspended_at IS NULL) = (suspended_reason IS NULL));

-- An ID photo is a photo, never a video.
ALTER TABLE media_assets ADD CONSTRAINT media_assets_seller_id_is_image CHECK (purpose::text <> 'SELLER_ID' OR kind::text = 'IMAGE');

CREATE TRIGGER sellers_touch_updated_at BEFORE UPDATE ON sellers
  FOR EACH ROW EXECUTE FUNCTION fn__touch_updated_at();

-- seller_applications and sellers have no grant at all: only procedures.

-- A seller decision is news about your own application: the notification's actor is you
-- (BR-SH-03, App Flow §16.12), the one case where recipient and actor are the same.
ALTER TABLE notifications DROP CONSTRAINT notifications_no_self;
ALTER TABLE notifications ADD CONSTRAINT notifications_no_self CHECK (
  recipient_id <> actor_id OR type IN ('SELLER_APPROVED', 'SELLER_REJECTED'));
ALTER TABLE notifications DROP CONSTRAINT notifications_target;
ALTER TABLE notifications ADD CONSTRAINT notifications_target CHECK (
  (type IN ('FOLLOW', 'FOLLOW_REQUEST', 'FOLLOW_ACCEPTED', 'SELLER_APPROVED', 'SELLER_REJECTED') AND post_id IS NULL AND comment_id IS NULL) OR
  (type = 'LIKE'    AND post_id IS NOT NULL AND comment_id IS NULL) OR
  (type = 'COMMENT' AND post_id IS NOT NULL AND comment_id IS NOT NULL) OR
  (type = 'REPLY'   AND post_id IS NOT NULL AND comment_id IS NOT NULL));

-- @function admin/fn_admin_decide_seller_application.sql
-- POST /admin/seller-applications/:id/approve · /reject (BR-SH-03, D-17, NFR-11; Kidili K6a). Only a
-- PENDING application (JA409 INVALID_STATE). Approve: the applicant becomes a seller with the shop
-- and payout number they applied with; the NIDA number and ID photo are kept while they sell.
-- Reject: the note is the reason the applicant sees (required, as for every admin action), and the
-- NIDA number and the ID photo are deleted at once. Either way the applicant gets an Activity row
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
    INSERT INTO sellers (user_id, application_id, shop_name, category, region, payout_network, payout_msisdn)
    VALUES (a.user_id, a.id, a.shop_name, a.category, a.region, a.payout_network, a.payout_msisdn);
  ELSE
    IF a.id_media_id IS NOT NULL THEN
      PERFORM fn__queue_media_deletion(ARRAY[a.id_media_id]);
    END IF;
    UPDATE seller_applications x SET status = 'REJECTED', reason = btrim(p_note), reviewed_by_id = p_admin_id,
           reviewed_at = now(), nida_enc = NULL, id_media_id = NULL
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
-- only through fn_admin_get_seller_id_photo), the applicant's account, the decision so far, the
-- seller's state once approved, and the applicant's earlier applications.
CREATE OR REPLACE FUNCTION fn_admin_get_seller_application(p_admin_id uuid, p_application_id uuid)
RETURNS TABLE (
  application_id uuid, status seller_application_status, shop_name varchar, category shop_category, about varchar,
  region varchar, payout_network payout_network, payout_msisdn varchar, legal_name varchar, nida_last4 char(4),
  has_id_photo boolean, created_at timestamptz, reviewed_at timestamptz, reviewed_by_name varchar, reason varchar,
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
         a.nida_last4, a.id_media_id IS NOT NULL, a.created_at, a.reviewed_at, adm.display_name, a.reason,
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

-- @function admin/fn_admin_get_seller_id_photo.sql
-- POST /admin/seller-applications/:id/id-photo (TRD §19.5, NFR-11): an admin chooses Show ID photo.
-- Returns the private variant's key, which the API turns into a short-lived presigned link, and
-- writes an admin_audit_log row saying who looked and when — every look, not only the first. The
-- key is null while the photo is still processing; JA404 ID_PHOTO_NOT_FOUND once it is gone.
CREATE OR REPLACE FUNCTION fn_admin_get_seller_id_photo(p_admin_id uuid, p_application_id uuid)
RETURNS TABLE (object_key text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_media uuid;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  SELECT a.id_media_id INTO v_media FROM seller_applications a WHERE a.id = p_application_id;
  IF v_media IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ID_PHOTO_NOT_FOUND';
  END IF;

  PERFORM fn__admin_audit(p_admin_id, 'SELLER_ID_VIEWED', 'SELLER_APPLICATION', p_application_id);
  RETURN QUERY SELECT v.object_key FROM (SELECT 1) one
  LEFT JOIN media_variants v ON v.media_id = v_media AND v.variant = 'FEED';
END $$;
-- @end-function

-- @function admin/fn_admin_list_seller_applications.sql
-- GET /admin/seller-applications?status=&cursor= (App Flow §16.11, Seller applications): one tab per
-- state, pending oldest first (the longest-waiting first), the others newest first. A row: the
-- applicant, shop, category, region, how old the account is, how many reports are against it, and
-- when they applied. Cursor: the last row's (created_at, application_id).
CREATE OR REPLACE FUNCTION fn_admin_list_seller_applications(
  p_admin_id    uuid,
  p_status      seller_application_status DEFAULT 'PENDING',
  p_cursor_time timestamptz               DEFAULT NULL,
  p_cursor_id   uuid                      DEFAULT NULL,
  p_limit       int                       DEFAULT 20)
RETURNS TABLE (
  application_id uuid, status seller_application_status, shop_name varchar, category shop_category, region varchar,
  created_at timestamptz, reviewed_at timestamptz,
  user_id uuid, username citext, display_name varchar, avatar_key text, user_status user_status,
  account_created_at timestamptz, reports_against int, suspended boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_status seller_application_status := COALESCE(p_status, 'PENDING');
  v_asc    boolean := v_status = 'PENDING';
  v_limit  int := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50) + 1;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);

  RETURN QUERY
  SELECT a.id, a.status, a.shop_name, a.category, a.region, a.created_at, a.reviewed_at,
         u.id, u.username, u.display_name, av.object_key, u.status, u.created_at,
         (SELECT count(*)::int FROM reports r WHERE r.reported_user_id = u.id),
         s.suspended_at IS NOT NULL
  FROM seller_applications a
  JOIN users u ON u.id = a.user_id
  LEFT JOIN sellers s ON s.application_id = a.id
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE a.status = v_status
    AND CASE WHEN v_asc
             THEN (a.created_at, a.id) > (COALESCE(p_cursor_time, '-infinity'), COALESCE(p_cursor_id, '00000000-0000-0000-0000-000000000000'::uuid))
             ELSE (a.created_at, a.id) < (COALESCE(p_cursor_time, 'infinity'), COALESCE(p_cursor_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)) END
  ORDER BY CASE WHEN v_asc THEN a.created_at END ASC, CASE WHEN v_asc THEN a.id END ASC,
           CASE WHEN NOT v_asc THEN a.created_at END DESC, CASE WHEN NOT v_asc THEN a.id END DESC
  LIMIT v_limit;
END $$;
-- @end-function

-- @function admin/fn_admin_set_seller_suspended.sql
-- POST /admin/sellers/:userId/suspend · /reinstate (BR-SH-03, D-17; Kidili K6a): an admin stops a
-- seller from selling — their products are hidden; open orders continue — or lets them sell again.
-- The note is the reason the seller sees on My shop. Not a seller: JA404 SELLER_NOT_FOUND; already in
-- that state: JA409 INVALID_STATE. Logged in moderation_actions.
CREATE OR REPLACE FUNCTION fn_admin_set_seller_suspended(p_admin_id uuid, p_user_id uuid, p_suspended boolean, p_note text)
RETURNS TABLE (user_id uuid, suspended boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  s sellers%ROWTYPE;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  PERFORM fn__require_note(p_note);

  SELECT * INTO s FROM sellers x WHERE x.user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'SELLER_NOT_FOUND';
  ELSIF (s.suspended_at IS NOT NULL) = p_suspended THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;

  UPDATE sellers x SET suspended_at = CASE WHEN p_suspended THEN now() END,
                       suspended_reason = CASE WHEN p_suspended THEN btrim(p_note) END
  WHERE x.user_id = p_user_id;
  INSERT INTO moderation_actions (admin_id, action, target_user_id, note)
  VALUES (p_admin_id, CASE WHEN p_suspended THEN 'SUSPEND_SELLER' ELSE 'REINSTATE_SELLER' END::moderation_action_type,
          p_user_id, btrim(p_note));

  RETURN QUERY SELECT p_user_id, p_suspended;
END $$;
-- @end-function

-- @function sellers/fn_get_my_seller.sql
-- GET /me/seller (App Flow §16.9 steps 1, 3): where the viewer stands as a seller — their shop if
-- approved (with its delivery fee, pick-up and whether it is suspended), and their latest
-- application with its state and, when rejected, the reason. Never the NIDA number or the photo.
CREATE OR REPLACE FUNCTION fn_get_my_seller(p_viewer_id uuid)
RETURNS TABLE (
  is_seller boolean, shop_name varchar, category shop_category, region varchar, payout_network payout_network,
  payout_msisdn varchar, delivery_fee_tzs bigint, offers_pickup boolean, approved_at timestamptz,
  suspended boolean, suspended_reason varchar,
  application_id uuid, application_status seller_application_status, application_shop_name varchar,
  application_reason varchar, applied_at timestamptz, reviewed_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  RETURN QUERY
  SELECT s.user_id IS NOT NULL, s.shop_name, s.category, s.region, s.payout_network, s.payout_msisdn,
         s.delivery_fee_tzs, s.offers_pickup, s.approved_at, s.suspended_at IS NOT NULL, s.suspended_reason,
         a.id, a.status, a.shop_name, a.reason, a.created_at, a.reviewed_at
  FROM (SELECT p_viewer_id AS id) v
  LEFT JOIN sellers s ON s.user_id = v.id
  LEFT JOIN LATERAL (
    SELECT x.* FROM seller_applications x WHERE x.user_id = v.id ORDER BY x.created_at DESC LIMIT 1
  ) a ON true;
END $$;
-- @end-function

-- @function sellers/fn_submit_seller_application.sql
-- POST /sellers/applications (BR-SH-02, D-17, NFR-11; Kidili K6a). Apply to sell: the shop's name
-- (2–60), what it sells (≤ 300), its category and region, the mobile-money network and number the
-- payouts go to (in the applicant's own name), the name on their ID, their NIDA number — sealed by
-- the API before it gets here, with its last four digits — and a photo of the ID (an upload with
-- purpose SELLER_ID, processed privately; the API enqueues it after commit), and acceptance of the
-- seller rules. One application waits at a time (JA409 APPLICATION_PENDING); a seller does not
-- apply again (JA409 ALREADY_SELLER). A rejected applicant may.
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
  p_rules_accepted boolean)
RETURNS TABLE (application_id uuid, status seller_application_status, media_to_process uuid[])
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  m    media_assets%ROWTYPE;
  v_id uuid;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM 1 FROM users u WHERE u.id = p_viewer_id FOR UPDATE;

  IF NOT COALESCE(p_rules_accepted, false) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA422', MESSAGE = 'RULES_NOT_ACCEPTED';
  END IF;
  IF EXISTS (SELECT 1 FROM sellers s WHERE s.user_id = p_viewer_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'ALREADY_SELLER';
  END IF;
  IF EXISTS (SELECT 1 FROM seller_applications a WHERE a.user_id = p_viewer_id AND a.status = 'PENDING') THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'APPLICATION_PENDING';
  END IF;
  IF length(btrim(COALESCE(p_shop_name, ''))) NOT BETWEEN 2 AND 60 OR length(btrim(COALESCE(p_region, ''))) NOT BETWEEN 2 AND 40
     OR length(btrim(COALESCE(p_legal_name, ''))) NOT BETWEEN 3 AND 100 OR length(btrim(p_about)) > 300
     OR p_payout_msisdn !~ '^\+255[67][0-9]{8}$' OR p_nida_last4 !~ '^[0-9]{4}$' OR p_nida_enc IS NULL THEN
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

  INSERT INTO seller_applications (user_id, shop_name, category, about, region, payout_network, payout_msisdn,
                                   legal_name, nida_enc, nida_last4, id_media_id, rules_accepted_at)
  VALUES (p_viewer_id, btrim(p_shop_name), p_category, NULLIF(btrim(p_about), ''), btrim(p_region), p_payout_network,
          p_payout_msisdn, btrim(p_legal_name), p_nida_enc, p_nida_last4, p_id_media_id, now())
  RETURNING id INTO v_id;
  UPDATE media_assets a SET status = 'UPLOADED', uploaded_at = now() WHERE a.id = p_id_media_id;

  RETURN QUERY SELECT v_id, 'PENDING'::seller_application_status, ARRAY[p_id_media_id];
END $$;
-- @end-function

-- @function sellers/fn_update_seller_settings.sql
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
