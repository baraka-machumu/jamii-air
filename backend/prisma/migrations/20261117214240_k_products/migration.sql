-- Increment K, stage K6b 2026-11-18 (BRS §6.3, BR-SH-01/04/05/15, Schema §28): the catalogue.
-- An approved seller lists products (up to 10 photos, a name, a category, a price in whole
-- shillings, options with stock, a description, pick-up or not), edits, pauses and deletes them;
-- Shops lists what is on sale, newest first, by category and search; a product can be reported and
-- an admin can hide it. A suspended seller's products are off sale (D-17).
-- CreateEnum
CREATE TYPE "product_status" AS ENUM ('ACTIVE', 'PAUSED', 'DELETED');

-- AlterTable
ALTER TABLE "moderation_actions" ADD COLUMN     "target_product_id" UUID;

-- AlterTable
ALTER TABLE "reports" ADD COLUMN     "target_product_id" UUID;

-- CreateTable
CREATE TABLE "products" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "seller_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "category" "shop_category" NOT NULL,
    "description" VARCHAR(2000),
    "price_tzs" BIGINT NOT NULL,
    "pickup_allowed" BOOLEAN NOT NULL DEFAULT true,
    "status" "product_status" NOT NULL DEFAULT 'ACTIVE',
    "hidden_at" TIMESTAMPTZ,
    "hidden_reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_media" (
    "product_id" UUID NOT NULL,
    "media_id" UUID NOT NULL,
    "position" SMALLINT NOT NULL DEFAULT 0,

    CONSTRAINT "product_media_pkey" PRIMARY KEY ("product_id","position")
);

-- CreateTable
CREATE TABLE "product_options" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "product_id" UUID NOT NULL,
    "label" VARCHAR(40),
    "stock" INTEGER NOT NULL DEFAULT 0,
    "reserved" INTEGER NOT NULL DEFAULT 0,
    "position" SMALLINT NOT NULL DEFAULT 0,
    "removed_at" TIMESTAMPTZ,

    CONSTRAINT "product_options_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "products_seller_id_created_at_id_idx" ON "products"("seller_id", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "product_media_media_id_key" ON "product_media"("media_id");

-- CreateIndex
CREATE INDEX "product_options_product_id_position_idx" ON "product_options"("product_id", "position");

-- CreateIndex
CREATE INDEX "reports_target_product_id_idx" ON "reports"("target_product_id");

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_media" ADD CONSTRAINT "product_media_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_media" ADD CONSTRAINT "product_media_media_id_fkey" FOREIGN KEY ("media_id") REFERENCES "media_assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_options" ADD CONSTRAINT "product_options_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_target_product_id_fkey" FOREIGN KEY ("target_product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_target_product_id_fkey" FOREIGN KEY ("target_product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ───────────── Constraints, indexes, triggers (Schema §5, §9; raw SQL) ─────────────

-- BR-SH-04: what a product carries. Prices are whole Tanzanian shillings (BR-SH-16).
ALTER TABLE products ADD CONSTRAINT products_name_len CHECK (length(btrim(name)) BETWEEN 2 AND 80);
ALTER TABLE products ADD CONSTRAINT products_description_len CHECK (description IS NULL OR length(btrim(description)) BETWEEN 1 AND 2000);
ALTER TABLE products ADD CONSTRAINT products_price CHECK (price_tzs BETWEEN 100 AND 100000000);
ALTER TABLE products ADD CONSTRAINT products_hidden_reason CHECK ((hidden_at IS NULL) = (hidden_reason IS NULL));
ALTER TABLE products ADD CONSTRAINT products_deleted CHECK ((status = 'DELETED') = (deleted_at IS NOT NULL));
-- Shops (BR-SH-01): what is on sale, newest first, by category; search by name.
CREATE INDEX products_on_sale_idx ON products (created_at DESC, id DESC) WHERE status = 'ACTIVE' AND hidden_at IS NULL;
CREATE INDEX products_on_sale_category_idx ON products (category, created_at DESC, id DESC) WHERE status = 'ACTIVE' AND hidden_at IS NULL;
CREATE INDEX products_name_trgm_idx ON products USING gin (name gin_trgm_ops) WHERE status = 'ACTIVE';

-- Options (BR-SH-04): 1–20 per product, stock per option; a product with no choices has a single
-- option with no label. Labels are unique within a product, ignoring case.
ALTER TABLE product_options ADD CONSTRAINT product_options_label_len CHECK (label IS NULL OR length(btrim(label)) BETWEEN 1 AND 40);
ALTER TABLE product_options ADD CONSTRAINT product_options_stock CHECK (stock BETWEEN 0 AND 100000 AND reserved BETWEEN 0 AND stock);
ALTER TABLE product_options ADD CONSTRAINT product_options_position CHECK (position BETWEEN 0 AND 19);
CREATE UNIQUE INDEX product_options_label_key ON product_options (product_id, lower(label)) WHERE removed_at IS NULL;

ALTER TABLE product_media ADD CONSTRAINT product_media_position CHECK (position BETWEEN 0 AND 9);
-- A product photo is never a video: media_assets_video_is_post (k_rooms) allows VIDEO only for
-- POST, STORY and ROOM_POST.

CREATE TRIGGER products_touch_updated_at BEFORE UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION fn__touch_updated_at();

-- The product tables have no grant at all: only procedures.

-- A report names exactly one kind of target (BR-SH-15 adds products).
ALTER TABLE reports DROP CONSTRAINT reports_target;
ALTER TABLE reports ADD CONSTRAINT reports_target CHECK (
  (target_type = 'USER'      AND num_nonnulls(target_post_id, target_comment_id, target_story_id, target_message_id, target_room_id, target_room_post_id, target_product_id) = 0) OR
  (target_type = 'POST'      AND num_nonnulls(target_comment_id, target_story_id, target_message_id, target_room_id, target_room_post_id, target_product_id) = 0) OR
  (target_type = 'COMMENT'   AND num_nonnulls(target_post_id, target_story_id, target_message_id, target_room_id, target_room_post_id, target_product_id) = 0) OR
  (target_type = 'STORY'     AND num_nonnulls(target_post_id, target_comment_id, target_message_id, target_room_id, target_room_post_id, target_product_id) = 0) OR
  (target_type = 'MESSAGE'   AND num_nonnulls(target_post_id, target_comment_id, target_story_id, target_room_id, target_room_post_id, target_product_id) = 0) OR
  (target_type = 'ROOM'      AND num_nonnulls(target_post_id, target_comment_id, target_story_id, target_message_id, target_room_post_id, target_product_id) = 0) OR
  (target_type = 'ROOM_POST' AND num_nonnulls(target_post_id, target_comment_id, target_story_id, target_message_id, target_room_id, target_product_id) = 0) OR
  (target_type = 'PRODUCT'   AND num_nonnulls(target_post_id, target_comment_id, target_story_id, target_message_id, target_room_id, target_room_post_id) = 0));

DROP INDEX reports_open_dedupe;
CREATE UNIQUE INDEX reports_open_dedupe
  ON reports (reporter_id, target_type,
              COALESCE(target_post_id, target_comment_id, target_story_id, target_message_id, target_room_id,
                       target_room_post_id, target_product_id, reported_user_id))
  WHERE status IN ('OPEN', 'REVIEWING');

-- New columns in RETURNS TABLE need the old version dropped first (the grants block below puts
-- EXECUTE back): fn_admin_list_reports gains the product target.
DROP FUNCTION fn_admin_list_reports(uuid, report_status[], report_target_type, timestamptz, uuid, int);

-- @function admin/fn_admin_get_product.sql
-- GET /admin/products/:id (BR-SH-15, App Flow §16.11, a product's page in the portal): the product in
-- any state with every photo, its options and stock, the seller and their shop (suspended or not),
-- its open reports, and what admins did to it. Unknown: JA404 PRODUCT_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn_admin_get_product(p_admin_id uuid, p_product_id uuid)
RETURNS TABLE (
  product_id uuid, name varchar, category shop_category, description varchar, price_tzs bigint,
  pickup_allowed boolean, status product_status, hidden_at timestamptz, hidden_reason varchar,
  created_at timestamptz, updated_at timestamptz, deleted_at timestamptz, media jsonb, options jsonb,
  seller_id uuid, seller_username citext, seller_display_name varchar, seller_avatar_key text,
  seller_status user_status, shop_name varchar, shop_region varchar, delivery_fee_tzs bigint,
  seller_suspended_at timestamptz, seller_suspended_reason varchar, reports jsonb, history jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  IF NOT EXISTS (SELECT 1 FROM products p WHERE p.id = p_product_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'PRODUCT_NOT_FOUND';
  END IF;

  RETURN QUERY
  SELECT p.id, p.name, p.category, p.description, p.price_tzs, p.pickup_allowed, p.status, p.hidden_at,
         p.hidden_reason, p.created_at, p.updated_at, p.deleted_at,
         COALESCE(fn__product_media(p.id, false), '[]'::jsonb), fn__product_options(p.id),
         u.id, u.username, u.display_name, av.object_key, u.status,
         s.shop_name, s.region, s.delivery_fee_tzs, s.suspended_at, s.suspended_reason,
         COALESCE((
           SELECT jsonb_agg(jsonb_build_object('reportId', r.id, 'status', r.status, 'reason', r.reason,
                    'reporterUsername', ru.username, 'createdAt', r.created_at) ORDER BY r.created_at DESC)
           FROM reports r JOIN users ru ON ru.id = r.reporter_id
           WHERE r.target_product_id = p.id AND r.status IN ('OPEN', 'REVIEWING')), '[]'::jsonb),
         COALESCE((
           SELECT jsonb_agg(jsonb_build_object('action', m.action, 'note', m.note, 'adminName', ma.display_name,
                    'createdAt', m.created_at) ORDER BY m.created_at DESC)
           FROM moderation_actions m JOIN admin_users ma ON ma.id = m.admin_id
           WHERE m.target_product_id = p.id), '[]'::jsonb)
  FROM products p
  JOIN sellers s ON s.user_id = p.seller_id
  JOIN users u ON u.id = p.seller_id
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE p.id = p_product_id;
END $$;
-- @end-function

-- @function admin/fn_admin_get_report.sql
-- GET /admin/reports/:id (App Flow §15.4): the report, a preview of the target (including hidden
-- or deleted content), other reports on the same target and the reported user's moderation
-- history. Opening an OPEN report moves it to REVIEWING. A story's preview carries its media, kept
-- while the report is open even after the story has ended (fn_maint_expire_stories; BR-ST-08).
-- A message comes with only the 10 messages before it in that chat, oldest first: the admin sees
-- what was reported and its context, never the whole conversation (BR-CH-08, BR-CH-09). A room
-- or a room post comes with what the room page needs to judge it (BR-UD-09, Kidili K4.2); a product
-- with its photos, price, options and shop (BR-SH-15, Kidili K6b).
CREATE OR REPLACE FUNCTION fn_admin_get_report(p_admin_id uuid, p_report_id uuid)
RETURNS TABLE (
  report_id uuid, status report_status, target_type report_target_type, reason report_reason,
  details varchar, created_at timestamptz, resolved_at timestamptz, resolved_by_name varchar,
  reporter_id uuid, reporter_username citext,
  reported_user_id uuid, reported_username citext, reported_display_name varchar,
  reported_user_status user_status, reported_avatar_key text,
  target jsonb, other_reports jsonb, user_history jsonb)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);

  UPDATE reports r SET status = 'REVIEWING' WHERE r.id = p_report_id AND r.status = 'OPEN';
  IF NOT EXISTS (SELECT 1 FROM reports r WHERE r.id = p_report_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'REPORT_NOT_FOUND';
  END IF;

  RETURN QUERY
  SELECT r.id, r.status, r.target_type, r.reason, r.details, r.created_at, r.resolved_at, adm.display_name,
         rep.id, rep.username,
         ru.id, ru.username, ru.display_name, ru.status, av.object_key,
         CASE r.target_type
           WHEN 'POST' THEN (
             SELECT jsonb_build_object('postId', p.id, 'status', p.status, 'caption', p.caption,
                      'createdAt', p.created_at, 'hiddenAt', p.hidden_at, 'deletedAt', p.deleted_at,
                      'feedKey', fv.object_key, 'thumbKey', tv.object_key)
             FROM posts p
             LEFT JOIN post_media pm ON pm.post_id = p.id AND pm.position = 0
             LEFT JOIN media_variants fv ON fv.media_id = pm.media_id AND fv.variant = 'FEED'
             LEFT JOIN media_variants tv ON tv.media_id = pm.media_id AND tv.variant = 'THUMB'
             WHERE p.id = r.target_post_id)
           WHEN 'COMMENT' THEN (
             SELECT jsonb_build_object('commentId', k.id, 'postId', k.post_id, 'body', k.body,
                      'createdAt', k.created_at, 'hiddenAt', k.hidden_at, 'deletedAt', k.deleted_at)
             FROM comments k WHERE k.id = r.target_comment_id)
           WHEN 'STORY' THEN (
             SELECT jsonb_build_object('storyId', s.id, 'status', s.status, 'text', s.text, 'kind', ma.kind,
                      'createdAt', s.created_at, 'expiresAt', s.expires_at, 'hiddenAt', s.hidden_at,
                      'deletedAt', s.deleted_at, 'feedKey', COALESCE(fv.object_key, pv.object_key),
                      'thumbKey', tv.object_key, 'videoKey', vv.object_key)
             FROM stories s
             JOIN media_assets ma ON ma.id = s.media_id
             LEFT JOIN media_variants fv ON fv.media_id = s.media_id AND fv.variant = 'FEED'
             LEFT JOIN media_variants pv ON pv.media_id = s.media_id AND pv.variant = 'POSTER'
             LEFT JOIN media_variants tv ON tv.media_id = s.media_id AND tv.variant = 'THUMB'
             LEFT JOIN media_variants vv ON vv.media_id = s.media_id AND vv.variant = 'VIDEO_720'
             WHERE s.id = r.target_story_id)
           WHEN 'MESSAGE' THEN (
             SELECT jsonb_build_object('messageId', x.id, 'conversationId', x.conversation_id, 'kind', x.kind,
                      'body', x.body, 'createdAt', x.created_at, 'deletedAt', x.deleted_at,
                      'feedKey', fv.object_key,
                      'context', COALESCE((
                        SELECT jsonb_agg(jsonb_build_object('messageId', c.id, 'senderUsername', cu.username,
                                 'kind', c.kind, 'body', c.body, 'createdAt', c.created_at,
                                 'deleted', c.deleted_at IS NOT NULL) ORDER BY c.id)
                        FROM (SELECT * FROM messages p WHERE p.conversation_id = x.conversation_id AND p.id < x.id
                              ORDER BY p.id DESC LIMIT 10) c
                        JOIN users cu ON cu.id = c.sender_id), '[]'::jsonb))
             FROM messages x
             LEFT JOIN media_variants fv ON fv.media_id = x.media_id AND fv.variant = 'FEED'
             WHERE x.id = r.target_message_id)
           WHEN 'ROOM' THEN (
             SELECT jsonb_build_object('roomId', x.id, 'name', x.name, 'about', x.about, 'topic', x.topic,
                      'memberCount', x.member_count, 'postCount', x.post_count, 'isListed', x.is_listed,
                      'closedAt', x.closed_at, 'closedReason', x.closed_reason, 'deletedAt', x.deleted_at,
                      'createdAt', x.created_at, 'avatarKey', rav.object_key)
             FROM rooms x
             LEFT JOIN media_variants rav ON rav.media_id = x.avatar_media_id AND rav.variant = 'AVATAR_M'
             WHERE x.id = r.target_room_id)
           WHEN 'ROOM_POST' THEN (
             SELECT jsonb_build_object('roomPostId', x.id, 'roomId', x.room_id, 'roomName', xr.name, 'kind', x.kind,
                      'body', x.body, 'status', x.status, 'createdAt', x.created_at, 'hiddenAt', x.hidden_at,
                      'hiddenReason', x.hidden_reason, 'deletedAt', x.deleted_at,
                      'media', COALESCE(fn__room_post_media(x.id), '[]'::jsonb),
                      'poll', fn__room_poll(NULL, x.id, true))
             FROM room_posts x JOIN rooms xr ON xr.id = x.room_id
             WHERE x.id = r.target_room_post_id)
           WHEN 'PRODUCT' THEN (
             SELECT jsonb_build_object('productId', x.id, 'name', x.name, 'category', x.category,
                      'description', x.description, 'priceTzs', x.price_tzs, 'status', x.status,
                      'createdAt', x.created_at, 'hiddenAt', x.hidden_at, 'hiddenReason', x.hidden_reason,
                      'deletedAt', x.deleted_at, 'shopName', xs.shop_name,
                      'media', COALESCE(fn__product_media(x.id, false), '[]'::jsonb),
                      'options', fn__product_options(x.id))
             FROM products x JOIN sellers xs ON xs.user_id = x.seller_id
             WHERE x.id = r.target_product_id)
           ELSE jsonb_build_object('userId', ru.id, 'bio', ru.bio, 'postCount', ru.post_count)
         END,
         COALESCE((
           SELECT jsonb_agg(jsonb_build_object('reportId', o.id, 'status', o.status, 'reason', o.reason,
                    'reporterUsername', ou.username, 'createdAt', o.created_at) ORDER BY o.created_at DESC)
           FROM reports o JOIN users ou ON ou.id = o.reporter_id
           WHERE o.id <> r.id AND o.target_type = r.target_type
             AND COALESCE(o.target_post_id, o.target_comment_id, o.target_story_id, o.target_message_id, o.target_room_id,
                          o.target_room_post_id, o.target_product_id, o.reported_user_id)
               = COALESCE(r.target_post_id, r.target_comment_id, r.target_story_id, r.target_message_id, r.target_room_id,
                          r.target_room_post_id, r.target_product_id, r.reported_user_id)), '[]'::jsonb),
         COALESCE((
           SELECT jsonb_agg(hist.item ORDER BY hist.created_at DESC) FROM (
             SELECT m.created_at, jsonb_build_object('action', m.action, 'note', m.note, 'adminName', ma.display_name,
                      'createdAt', m.created_at) AS item
             FROM moderation_actions m JOIN admin_users ma ON ma.id = m.admin_id
             WHERE m.target_user_id = r.reported_user_id
             ORDER BY m.created_at DESC LIMIT 20) hist), '[]'::jsonb)
  FROM reports r
  JOIN users rep ON rep.id = r.reporter_id
  JOIN users ru ON ru.id = r.reported_user_id
  LEFT JOIN admin_users adm ON adm.id = r.resolved_by_id
  LEFT JOIN media_variants av ON av.media_id = ru.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE r.id = p_report_id;
END $$;
-- @end-function

-- @function admin/fn_admin_list_products.sql
-- GET /admin/products?filter=&q=&cursor= (BR-SH-15, App Flow §16.11, portal Shops → Products): every
-- product, newest first, with its state, cover, shop, whether the shop is suspended and its open
-- reports. p_filter: NULL = all but deleted; HIDDEN = hidden by an admin; REPORTED = with an open
-- report; DELETED = deleted by the seller. p_query matches the product's or the shop's name or the
-- seller's username. Anything else in p_filter is JA400 INVALID_FILTER.
CREATE OR REPLACE FUNCTION fn_admin_list_products(
  p_admin_id    uuid,
  p_filter      text        DEFAULT NULL,
  p_query       text        DEFAULT NULL,
  p_cursor_time timestamptz DEFAULT NULL,
  p_cursor_id   uuid        DEFAULT NULL,
  p_limit       int         DEFAULT 20)
RETURNS TABLE (
  product_id uuid, name varchar, category shop_category, price_tzs bigint, status product_status,
  hidden_at timestamptz, cover jsonb, seller_id uuid, seller_username citext, shop_name varchar,
  seller_suspended boolean, open_reports int, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c       record := fn__cursor(p_cursor_time, p_cursor_id, p_limit);
  v_query text   := lower(NULLIF(btrim(p_query), ''));
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  IF p_filter IS NOT NULL AND p_filter NOT IN ('HIDDEN', 'REPORTED', 'DELETED') THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'INVALID_FILTER';
  END IF;

  RETURN QUERY
  SELECT p.id, p.name, p.category, p.price_tzs, p.status, p.hidden_at, fn__product_cover(p.id),
         u.id, u.username, s.shop_name, s.suspended_at IS NOT NULL,
         (SELECT count(*)::int FROM reports r WHERE r.target_product_id = p.id AND r.status IN ('OPEN', 'REVIEWING')),
         p.created_at
  FROM products p
  JOIN sellers s ON s.user_id = p.seller_id
  JOIN users u ON u.id = p.seller_id
  WHERE (CASE p_filter
           WHEN 'HIDDEN' THEN p.hidden_at IS NOT NULL AND p.status <> 'DELETED'
           WHEN 'REPORTED' THEN EXISTS (SELECT 1 FROM reports r WHERE r.target_product_id = p.id
                                          AND r.status IN ('OPEN', 'REVIEWING'))
           WHEN 'DELETED' THEN p.status = 'DELETED'
           ELSE p.status <> 'DELETED' END)
    AND (v_query IS NULL OR strpos(lower(p.name), v_query) > 0 OR strpos(lower(s.shop_name), v_query) > 0
         OR strpos(lower(u.username::text), v_query) > 0)
    AND (p.created_at, p.id) < (c.cursor_time, c.cursor_id)
  ORDER BY p.created_at DESC, p.id DESC
  LIMIT c.page_limit;
END $$;
-- @end-function

-- @function admin/fn_admin_list_reports.sql
-- GET /admin/reports?status=&type=&cursor= (BR-SF-03, moderation queue). Oldest first, so the
-- longest-waiting reports are handled first; cursor = the last row's (created_at, report_id).
-- p_statuses NULL = OPEN and REVIEWING. Admins see reporters and hidden content (AP-08). A story's
-- preview is its text and its thumbnail (BR-ST-08, Kidili K3.5); a message's, its text (BR-CH-08);
-- a room's, its name; a room post's, its text and first photo's thumbnail (BR-UD-09, Kidili K4.2);
-- a product's, its name and cover (BR-SH-15, Kidili K6b).
CREATE OR REPLACE FUNCTION fn_admin_list_reports(
  p_admin_id    uuid,
  p_statuses    report_status[]    DEFAULT NULL,
  p_target_type report_target_type DEFAULT NULL,
  p_cursor_time timestamptz        DEFAULT NULL,
  p_cursor_id   uuid               DEFAULT NULL,
  p_limit       int                DEFAULT 20)
RETURNS TABLE (
  report_id uuid, status report_status, target_type report_target_type, reason report_reason,
  details varchar, created_at timestamptz,
  reporter_id uuid, reporter_username citext,
  reported_user_id uuid, reported_username citext, reported_user_status user_status,
  target_post_id uuid, target_comment_id uuid, target_story_id uuid, target_message_id uuid,
  target_room_id uuid, target_room_post_id uuid, target_product_id uuid, target_preview text, target_thumb_key text,
  open_reports_on_target int)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_statuses report_status[] := COALESCE(p_statuses, ARRAY['OPEN', 'REVIEWING']::report_status[]);
  v_time     timestamptz     := COALESCE(p_cursor_time, '-infinity');
  v_id       uuid            := COALESCE(p_cursor_id, '00000000-0000-0000-0000-000000000000');
  v_limit    int             := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50) + 1;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);

  RETURN QUERY
  SELECT r.id, r.status, r.target_type, r.reason, r.details, r.created_at,
         rep.id, rep.username,
         ru.id, ru.username, ru.status,
         r.target_post_id, r.target_comment_id, r.target_story_id, r.target_message_id,
         r.target_room_id, r.target_room_post_id, r.target_product_id,
         (CASE r.target_type WHEN 'POST' THEN left(p.caption, 140)
                             WHEN 'COMMENT' THEN left(k.body, 140)
                             WHEN 'STORY' THEN st.text
                             WHEN 'MESSAGE' THEN COALESCE(left(msg.body, 140), CASE WHEN msg.kind = 'PHOTO' THEN '[photo]' END)
                             WHEN 'ROOM' THEN rm.name::text
                             WHEN 'ROOM_POST' THEN COALESCE(left(rp.body, 140), '[' || lower(rp.kind::text) || ']')
                             WHEN 'PRODUCT' THEN pr.name::text
                             ELSE ru.display_name END)::text,
         COALESCE(tv.object_key, sv.object_key, rv.object_key, fn__product_cover(pr.id)->>'thumbKey'),
         (SELECT count(*)::int FROM reports o
          WHERE o.status IN ('OPEN', 'REVIEWING') AND o.target_type = r.target_type
            AND COALESCE(o.target_post_id, o.target_comment_id, o.target_story_id, o.target_message_id, o.target_room_id,
                         o.target_room_post_id, o.target_product_id, o.reported_user_id)
              = COALESCE(r.target_post_id, r.target_comment_id, r.target_story_id, r.target_message_id, r.target_room_id,
                         r.target_room_post_id, r.target_product_id, r.reported_user_id))
  FROM reports r
  JOIN users rep ON rep.id = r.reporter_id
  JOIN users ru ON ru.id = r.reported_user_id
  LEFT JOIN posts p ON p.id = r.target_post_id
  LEFT JOIN comments k ON k.id = r.target_comment_id
  LEFT JOIN post_media pm ON pm.post_id = COALESCE(r.target_post_id, k.post_id) AND pm.position = 0
  LEFT JOIN media_variants tv ON tv.media_id = pm.media_id AND tv.variant = 'THUMB'
  LEFT JOIN stories st ON st.id = r.target_story_id
  LEFT JOIN media_variants sv ON sv.media_id = st.media_id AND sv.variant = 'THUMB'
  LEFT JOIN messages msg ON msg.id = r.target_message_id
  LEFT JOIN rooms rm ON rm.id = r.target_room_id
  LEFT JOIN room_posts rp ON rp.id = r.target_room_post_id
  LEFT JOIN room_post_media rpm ON rpm.room_post_id = rp.id AND rpm.position = 0
  LEFT JOIN media_variants rv ON rv.media_id = rpm.media_id AND rv.variant = 'THUMB'
  LEFT JOIN products pr ON pr.id = r.target_product_id
  WHERE r.status = ANY (v_statuses)
    AND (p_target_type IS NULL OR r.target_type = p_target_type)
    AND (r.created_at, r.id) > (v_time, v_id)
  ORDER BY r.created_at, r.id
  LIMIT v_limit;
END $$;
-- @end-function

-- @function admin/fn_admin_set_product_hidden.sql
-- POST /admin/products/:id/hide · /unhide (BR-SH-15). Hide: gone from Shops and its page at once; the
-- seller still has it in My shop with the reason (the note), which is how they are told why.
-- Unhide: back on sale, if the seller has not paused it. A deleted product, hiding a hidden one or
-- unhiding a visible one is JA409 INVALID_STATE. Logged in moderation_actions; closes p_report_id
-- if given.
CREATE OR REPLACE FUNCTION fn_admin_set_product_hidden(
  p_admin_id uuid, p_product_id uuid, p_hidden boolean, p_note text, p_report_id uuid DEFAULT NULL)
RETURNS TABLE (product_id uuid, hidden boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  p products%ROWTYPE;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  PERFORM fn__require_note(p_note);

  SELECT * INTO p FROM products x WHERE x.id = p_product_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'PRODUCT_NOT_FOUND';
  ELSIF p.status = 'DELETED' OR (p.hidden_at IS NOT NULL) = p_hidden THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;

  UPDATE products x SET hidden_at = CASE WHEN p_hidden THEN now() END,
                        hidden_reason = CASE WHEN p_hidden THEN btrim(p_note) END
  WHERE x.id = p_product_id;

  PERFORM fn__close_report(p_report_id, p_admin_id);
  INSERT INTO moderation_actions (admin_id, action, report_id, target_user_id, target_product_id, note)
  VALUES (p_admin_id, CASE WHEN p_hidden THEN 'HIDE_PRODUCT' ELSE 'UNHIDE_PRODUCT' END::moderation_action_type,
          p_report_id, p.seller_id, p_product_id, btrim(p_note));

  RETURN QUERY SELECT p_product_id, p_hidden;
END $$;
-- @end-function

-- @function safety/fn_submit_report.sql
-- POST /reports (BR-SF-02). The target must be something the viewer can see: an ACTIVE user who
-- has not blocked them, or a visible post / comment / live story (JA404 otherwise; BR-ST-08), or
-- a message the other person sent the reporter in their chat (BR-CH-08), or a room they may open
-- or a published post in one (BR-UD-09; the host is the reported user), or a product on sale
-- (BR-SH-15; the seller is the reported user). Reporting yourself or
-- your own content is JA422 CANNOT_REPORT_SELF. A second report of the same target by the same
-- reporter while the first is open returns the first (created = false).
CREATE OR REPLACE FUNCTION fn_submit_report(
  p_viewer_id   uuid,
  p_target_type report_target_type,
  p_target_id   uuid,
  p_reason      report_reason,
  p_details     text)
RETURNS TABLE (report_id uuid, created boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_reported uuid;
  v_post_id  uuid;
  v_id       uuid;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  IF p_target_type = 'USER' THEN
    SELECT u.id INTO v_reported FROM users u
    WHERE u.id = p_target_id AND u.status = 'ACTIVE'
      AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = u.id AND b.blocked_id = p_viewer_id);
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'USER_NOT_FOUND';
    END IF;
  ELSIF p_target_type = 'POST' THEN
    v_reported := fn__assert_post_visible(p_viewer_id, p_target_id);
  ELSIF p_target_type = 'STORY' THEN
    v_reported := fn__assert_story_visible(p_viewer_id, p_target_id);
  ELSIF p_target_type = 'ROOM' THEN
    v_reported := (fn__assert_room_visible(p_viewer_id, p_target_id)).host_id;
  ELSIF p_target_type = 'ROOM_POST' THEN
    SELECT x.author_id, x.room_id INTO v_reported, v_post_id FROM room_posts x
    WHERE x.id = p_target_id AND x.status = 'PUBLISHED';
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ROOM_POST_NOT_FOUND';
    END IF;
    BEGIN
      PERFORM fn__assert_room_visible(p_viewer_id, v_post_id);
    EXCEPTION WHEN SQLSTATE 'JA404' THEN
      RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ROOM_POST_NOT_FOUND';
    END;
  ELSIF p_target_type = 'PRODUCT' THEN
    IF NOT fn__product_on_sale(p_viewer_id, p_target_id) THEN
      RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'PRODUCT_NOT_FOUND';
    END IF;
    SELECT x.seller_id INTO v_reported FROM products x WHERE x.id = p_target_id;
  ELSIF p_target_type = 'MESSAGE' THEN
    SELECT x.sender_id INTO v_reported FROM messages x
    JOIN conversation_members cm ON cm.conversation_id = x.conversation_id AND cm.user_id = p_viewer_id
    WHERE x.id = p_target_id AND x.deleted_at IS NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'MESSAGE_NOT_FOUND';
    END IF;
  ELSE
    SELECT k.author_id, k.post_id INTO v_reported, v_post_id FROM comments k
    JOIN users u ON u.id = k.author_id AND u.status = 'ACTIVE'
    WHERE k.id = p_target_id AND k.deleted_at IS NULL AND k.hidden_at IS NULL
      AND NOT fn__is_blocked_either_way(p_viewer_id, k.author_id);
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'COMMENT_NOT_FOUND';
    END IF;
    BEGIN
      PERFORM fn__assert_post_visible(p_viewer_id, v_post_id);
    EXCEPTION WHEN SQLSTATE 'JA404' THEN
      RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'COMMENT_NOT_FOUND';
    END;
  END IF;

  IF v_reported = p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA422', MESSAGE = 'CANNOT_REPORT_SELF';
  END IF;

  INSERT INTO reports (reporter_id, target_type, target_post_id, target_comment_id, target_story_id, target_message_id,
                       target_room_id, target_room_post_id, target_product_id, reported_user_id, reason, details)
  VALUES (p_viewer_id, p_target_type,
          CASE WHEN p_target_type = 'POST' THEN p_target_id END,
          CASE WHEN p_target_type = 'COMMENT' THEN p_target_id END,
          CASE WHEN p_target_type = 'STORY' THEN p_target_id END,
          CASE WHEN p_target_type = 'MESSAGE' THEN p_target_id END,
          CASE WHEN p_target_type = 'ROOM' THEN p_target_id END,
          CASE WHEN p_target_type = 'ROOM_POST' THEN p_target_id END,
          CASE WHEN p_target_type = 'PRODUCT' THEN p_target_id END,
          v_reported, p_reason, NULLIF(btrim(p_details), ''))
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NOT NULL THEN
    RETURN QUERY SELECT v_id, true; RETURN;
  END IF;

  RETURN QUERY
  SELECT r.id, false FROM reports r
  WHERE r.reporter_id = p_viewer_id AND r.target_type = p_target_type
    AND COALESCE(r.target_post_id, r.target_comment_id, r.target_story_id, r.target_message_id, r.target_room_id,
                 r.target_room_post_id, r.target_product_id, r.reported_user_id) = p_target_id
    AND r.status IN ('OPEN', 'REVIEWING');
END $$;
-- @end-function

-- @function shops/fn__assert_selling.sql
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
-- @end-function

-- @function shops/fn__product_cover.sql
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
-- @end-function

-- @function shops/fn__product_media.sql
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
-- @end-function

-- @function shops/fn__product_on_sale.sql
-- Whether a buyer may see a product (BR-SH-01, BR-SH-15, D-17): ACTIVE, not hidden by an admin, the
-- seller neither suspended by Kidili nor anything but an ACTIVE account, at least one photo ready,
-- and no block either way between viewer and seller. Pausing, hiding, a suspension or a block take
-- it out of Shops and its page at once.
CREATE OR REPLACE FUNCTION fn__product_on_sale(p_viewer_id uuid, p_product_id uuid)
RETURNS boolean
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM products p
    JOIN sellers s ON s.user_id = p.seller_id AND s.suspended_at IS NULL
    JOIN users u ON u.id = p.seller_id AND u.status = 'ACTIVE'
    WHERE p.id = p_product_id AND p.status = 'ACTIVE' AND p.hidden_at IS NULL
      AND EXISTS (SELECT 1 FROM product_media pm JOIN media_assets ma ON ma.id = pm.media_id
                  WHERE pm.product_id = p.id AND ma.status = 'READY')
      AND NOT fn__is_blocked_either_way(p_viewer_id, p.seller_id))
$$;
-- @end-function

-- @function shops/fn__product_options.sql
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
-- @end-function

-- @function shops/fn__save_product_parts.sql
-- Photos and options of a product, for fn_create_product and fn_update_product (BR-SH-04).
-- p_media_ids, 1–10 distinct, in order: each one already this product's photo (kept), or the
-- viewer's own fresh upload with purpose PRODUCT (attached and sent to processing). A photo left out
-- is deleted. Someone else's upload is JA404 MEDIA_NOT_FOUND; anything else JA400
-- MEDIA_NOT_ATTACHABLE; no photo or more than ten, JA400 PRODUCT_INVALID.
-- p_options: [{ "id"?: uuid, "label": text | null, "stock": 0–100000 }], 1–20. One option with no
-- label = a product without choices; otherwise every label is 1–40 characters and unique ignoring
-- case. An id keeps that option (so carts and orders that name it follow it); an option left out is
-- removed, not deleted. Anything else is JA400 PRODUCT_OPTIONS_INVALID.
-- Returns the uploads to process.
CREATE OR REPLACE FUNCTION fn__save_product_parts(
  p_viewer_id uuid, p_product_id uuid, p_media_ids uuid[], p_options jsonb)
RETURNS uuid[]
LANGUAGE plpgsql VOLATILE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_media   uuid[] := COALESCE(p_media_ids, '{}');
  v_new     uuid[] := '{}';
  v_gone    uuid[];
  v_m       record;
  v_opt     jsonb;
  v_count   int;
  v_label   text;
  v_stock   int;
  v_pos     int := 0;
BEGIN
  -- Photos.
  IF cardinality(v_media) NOT BETWEEN 1 AND 10 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'PRODUCT_INVALID';
  ELSIF (SELECT count(DISTINCT x) FROM unnest(v_media) x) <> cardinality(v_media) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'MEDIA_NOT_ATTACHABLE';
  END IF;
  FOR v_m IN
    SELECT m.id, m.owner_id, m.purpose, m.status, m.kind, pm.product_id
    FROM media_assets m LEFT JOIN product_media pm ON pm.media_id = m.id
    WHERE m.id = ANY (v_media) ORDER BY m.id FOR UPDATE OF m
  LOOP
    IF v_m.owner_id <> p_viewer_id THEN
      RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'MEDIA_NOT_FOUND';
    ELSIF v_m.product_id IS NOT NULL THEN
      IF v_m.product_id <> p_product_id OR v_m.status = 'DELETED' THEN
        RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'MEDIA_NOT_ATTACHABLE';
      END IF;
    ELSIF v_m.purpose <> 'PRODUCT' OR v_m.status <> 'PENDING_UPLOAD' OR v_m.kind <> 'IMAGE' THEN
      RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'MEDIA_NOT_ATTACHABLE';
    ELSE
      v_new := v_new || v_m.id;
    END IF;
  END LOOP;
  IF (SELECT count(*) FROM media_assets m WHERE m.id = ANY (v_media)) <> cardinality(v_media) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'MEDIA_NOT_FOUND';
  END IF;

  SELECT array_agg(pm.media_id) INTO v_gone FROM product_media pm
  WHERE pm.product_id = p_product_id AND NOT (pm.media_id = ANY (v_media));
  DELETE FROM product_media pm WHERE pm.product_id = p_product_id;
  INSERT INTO product_media (product_id, media_id, position)
  SELECT p_product_id, t.media_id, (t.ord - 1)::smallint FROM unnest(v_media) WITH ORDINALITY AS t(media_id, ord);
  IF v_gone IS NOT NULL THEN
    PERFORM fn__queue_media_deletion(v_gone);
  END IF;
  UPDATE media_assets m SET status = 'UPLOADED', uploaded_at = now() WHERE m.id = ANY (v_new);

  -- Options.
  IF jsonb_typeof(p_options) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'PRODUCT_OPTIONS_INVALID';
  END IF;
  v_count := jsonb_array_length(p_options);
  IF v_count NOT BETWEEN 1 AND 20
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_options) o
                WHERE jsonb_typeof(o) <> 'object'
                   OR CASE WHEN jsonb_typeof(o->'stock') = 'number'
                           THEN (o->>'stock')::numeric NOT BETWEEN 0 AND 100000 OR (o->>'stock')::numeric % 1 <> 0
                           ELSE true END
                   OR (o ? 'id' AND jsonb_typeof(o->'id') <> 'null'
                       AND NOT EXISTS (SELECT 1 FROM product_options x
                                       WHERE x.id::text = o->>'id' AND x.product_id = p_product_id
                                         AND x.removed_at IS NULL)))
     OR (v_count > 1 AND EXISTS (SELECT 1 FROM jsonb_array_elements(p_options) o
                                 WHERE length(btrim(COALESCE(o->>'label', ''))) NOT BETWEEN 1 AND 40))
     OR (v_count = 1 AND length(btrim(COALESCE(p_options->0->>'label', ''))) > 40)
     OR (SELECT count(DISTINCT lower(btrim(o->>'label'))) FROM jsonb_array_elements(p_options) o) <>
        (SELECT count(o->>'label') FROM jsonb_array_elements(p_options) o)
     OR (SELECT count(DISTINCT o->>'id') FROM jsonb_array_elements(p_options) o) <>
        (SELECT count(o->>'id') FROM jsonb_array_elements(p_options) o) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'PRODUCT_OPTIONS_INVALID';
  END IF;

  -- Everything is removed first, then what was sent comes back, so two options may swap labels.
  UPDATE product_options x SET removed_at = now() WHERE x.product_id = p_product_id AND x.removed_at IS NULL;
  FOR v_opt IN SELECT o FROM jsonb_array_elements(p_options) o LOOP
    v_label := NULLIF(btrim(v_opt->>'label'), '');
    v_stock := (v_opt->>'stock')::int;
    IF v_opt->>'id' IS NOT NULL THEN
      UPDATE product_options x SET label = v_label, stock = GREATEST(v_stock, x.reserved), position = v_pos, removed_at = NULL
      WHERE x.id = (v_opt->>'id')::uuid;
    ELSE
      INSERT INTO product_options (product_id, label, stock, position) VALUES (p_product_id, v_label, v_stock, v_pos);
    END IF;
    v_pos := v_pos + 1;
  END LOOP;

  RETURN v_new;
END $$;
-- @end-function

-- @function shops/fn_create_product.sql
-- POST /products (BR-SH-04, App Flow §16.9 step 2, New product). Only an approved seller whose shop
-- is not suspended (fn__assert_selling). Name 2–80, a category, price 100–100,000,000 TSh in whole
-- shillings, description ≤ 2000 (optional), pick-up allowed or not, 1–10 photos (uploads with
-- purpose PRODUCT) and 1–20 options with stock (fn__save_product_parts). On sale at once: Shops
-- lists it as soon as its first photo is processed (fn__product_on_sale). JA400 PRODUCT_INVALID for
-- a field out of range.
--
-- Idempotency-Key: a repeat with the same key and request hash returns the original product
-- (replayed = true, nothing to process); the same key with a different request is JA409.
CREATE OR REPLACE FUNCTION fn_create_product(
  p_viewer_id       uuid,
  p_name            text,
  p_category        shop_category,
  p_description     text,
  p_price_tzs       bigint,
  p_pickup_allowed  boolean,
  p_media_ids       uuid[],
  p_options         jsonb,
  p_idempotency_key text,
  p_request_hash    text)
RETURNS TABLE (product_id uuid, media_to_process uuid[], replayed boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c_route  constant text := 'POST /products';
  v_replay jsonb;
  v_id     uuid;
  v_name   text := btrim(p_name);
  v_desc   text := NULLIF(btrim(p_description), '');
  v_media  uuid[];
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_selling(p_viewer_id, true);

  IF p_idempotency_key IS NOT NULL THEN
    v_replay := fn__claim_idempotency_key(p_viewer_id, p_idempotency_key, c_route, p_request_hash);
    IF v_replay IS NOT NULL THEN
      RETURN QUERY SELECT (v_replay->>'productId')::uuid, '{}'::uuid[], true;
      RETURN;
    END IF;
  END IF;

  IF length(v_name) IS NULL OR length(v_name) NOT BETWEEN 2 AND 80 OR p_category IS NULL
     OR length(v_desc) > 2000 OR p_price_tzs IS NULL OR p_price_tzs NOT BETWEEN 100 AND 100000000
     OR p_pickup_allowed IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'PRODUCT_INVALID';
  END IF;

  INSERT INTO products (seller_id, name, category, description, price_tzs, pickup_allowed)
  VALUES (p_viewer_id, v_name, p_category, v_desc, p_price_tzs, p_pickup_allowed)
  RETURNING id INTO v_id;
  v_media := fn__save_product_parts(p_viewer_id, v_id, p_media_ids, p_options);

  IF p_idempotency_key IS NOT NULL THEN
    UPDATE idempotency_keys k SET response_body = jsonb_build_object('productId', v_id)
    WHERE k.user_id = p_viewer_id AND k.key = p_idempotency_key;
  END IF;

  RETURN QUERY SELECT v_id, v_media, false;
END $$;
-- @end-function

-- @function shops/fn_delete_product.sql
-- DELETE /products/:id (BR-SH-04): gone from Shops and My shop. The row stays, DELETED, for orders
-- that name it (K6c); its photos are deleted now. Allowed while the shop is suspended. Already
-- deleted or someone else's: JA404 PRODUCT_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn_delete_product(p_viewer_id uuid, p_product_id uuid)
RETURNS TABLE (product_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_media uuid[];
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_selling(p_viewer_id, false);

  UPDATE products p SET status = 'DELETED', deleted_at = now()
  WHERE p.id = p_product_id AND p.seller_id = p_viewer_id AND p.status <> 'DELETED';
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'PRODUCT_NOT_FOUND';
  END IF;

  SELECT array_agg(pm.media_id) INTO v_media FROM product_media pm WHERE pm.product_id = p_product_id;
  IF v_media IS NOT NULL THEN
    PERFORM fn__queue_media_deletion(v_media);
  END IF;

  RETURN QUERY SELECT p_product_id;
END $$;
-- @end-function

-- @function shops/fn_get_my_products.sql
-- GET /me/products?cursor= (BR-SH-04, App Flow §16.9 step 3, My shop → Products): the seller's own
-- products that are not deleted, newest first, each with its state (ACTIVE or PAUSED, and why an
-- admin hid it), its cover (null while no photo is ready), how many photos are still being
-- processed, the options' stock in total and how many named options there are. Not a seller: JA403.
CREATE OR REPLACE FUNCTION fn_get_my_products(
  p_viewer_id   uuid,
  p_cursor_time timestamptz DEFAULT NULL,
  p_cursor_id   uuid        DEFAULT NULL,
  p_limit       int         DEFAULT 20)
RETURNS TABLE (
  product_id uuid, name varchar, category shop_category, price_tzs bigint, status product_status,
  hidden_reason varchar, cover jsonb, photos_processing int, stock_total int, option_count int,
  created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c record := fn__cursor(p_cursor_time, p_cursor_id, p_limit);
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_selling(p_viewer_id, false);

  RETURN QUERY
  SELECT p.id, p.name, p.category, p.price_tzs, p.status, p.hidden_reason, fn__product_cover(p.id),
         (SELECT count(*)::int FROM product_media pm JOIN media_assets ma ON ma.id = pm.media_id
          WHERE pm.product_id = p.id AND ma.status IN ('PENDING_UPLOAD', 'UPLOADED', 'PROCESSING')),
         (SELECT COALESCE(sum(o.stock - o.reserved), 0)::int FROM product_options o
          WHERE o.product_id = p.id AND o.removed_at IS NULL),
         (SELECT count(*)::int FROM product_options o WHERE o.product_id = p.id AND o.removed_at IS NULL AND o.label IS NOT NULL),
         p.created_at
  FROM products p
  WHERE p.seller_id = p_viewer_id AND p.status <> 'DELETED'
    AND (p.created_at, p.id) < (c.cursor_time, c.cursor_id)
  ORDER BY p.created_at DESC, p.id DESC
  LIMIT c.page_limit;
END $$;
-- @end-function

-- @function shops/fn_get_product.sql
-- GET /products/:id (BR-SH-05, App Flow §16.8 step 2; Edit product, §16.9 step 3): a product on sale
-- (fn__product_on_sale), or the viewer's own that is not deleted. Its photos (the seller's own view
-- has every photo with its status; a buyer's only the ready ones), name, category, price,
-- description, options with stock, and the shop: who sells it (with Message), the one delivery fee
-- per order and whether pick-up is possible (the product allows it and the shop offers it). The
-- seller also sees why an admin hid it and whether the shop is suspended. Anything else is JA404
-- PRODUCT_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn_get_product(p_viewer_id uuid, p_product_id uuid)
RETURNS TABLE (
  product_id uuid, name varchar, category shop_category, description varchar, price_tzs bigint,
  pickup_allowed boolean, pickup_available boolean, status product_status, hidden_reason varchar,
  is_mine boolean, media jsonb, options jsonb,
  seller_id uuid, seller_username citext, seller_display_name varchar, seller_avatar_key text,
  seller_is_verified boolean, shop_name varchar, shop_region varchar, delivery_fee_tzs bigint,
  shop_suspended boolean, created_at timestamptz, updated_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_mine boolean;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  SELECT p.seller_id = p_viewer_id INTO v_mine FROM products p WHERE p.id = p_product_id AND p.status <> 'DELETED';
  IF NOT FOUND OR (NOT v_mine AND NOT fn__product_on_sale(p_viewer_id, p_product_id)) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'PRODUCT_NOT_FOUND';
  END IF;

  RETURN QUERY
  SELECT p.id, p.name, p.category, p.description, p.price_tzs,
         p.pickup_allowed, p.pickup_allowed AND s.offers_pickup,
         p.status, CASE WHEN v_mine THEN p.hidden_reason END, v_mine,
         COALESCE(fn__product_media(p.id, NOT v_mine), '[]'::jsonb), fn__product_options(p.id),
         u.id, u.username, u.display_name, av.object_key, u.is_verified,
         s.shop_name, s.region, s.delivery_fee_tzs, v_mine AND s.suspended_at IS NOT NULL,
         p.created_at, p.updated_at
  FROM products p
  JOIN sellers s ON s.user_id = p.seller_id
  JOIN users u ON u.id = p.seller_id
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE p.id = p_product_id;
END $$;
-- @end-function

-- @function shops/fn_get_shop_products.sql
-- GET /shops/products?sellerId=&category=&q=&cursor= (BR-SH-01, App Flow §16.8 step 1; a seller's
-- Shop tab on their profile, §16.10): products on sale (fn__product_on_sale's rule), newest first,
-- optionally of one shop, one category, and with p_query in the product's or the shop's name.
-- in_stock: some option still has stock. Cursor: the last row's (created_at, product_id).
CREATE OR REPLACE FUNCTION fn_get_shop_products(
  p_viewer_id   uuid,
  p_seller_id   uuid          DEFAULT NULL,
  p_category    shop_category DEFAULT NULL,
  p_query       text          DEFAULT NULL,
  p_cursor_time timestamptz   DEFAULT NULL,
  p_cursor_id   uuid          DEFAULT NULL,
  p_limit       int           DEFAULT 20)
RETURNS TABLE (
  product_id uuid, name varchar, category shop_category, price_tzs bigint, cover jsonb, in_stock boolean,
  seller_id uuid, seller_username citext, shop_name varchar, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c       record := fn__cursor(p_cursor_time, p_cursor_id, p_limit);
  v_query text   := lower(NULLIF(btrim(p_query), ''));
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  RETURN QUERY
  SELECT p.id, p.name, p.category, p.price_tzs, fn__product_cover(p.id),
         EXISTS (SELECT 1 FROM product_options o WHERE o.product_id = p.id AND o.removed_at IS NULL AND o.stock > o.reserved),
         s.user_id, u.username, s.shop_name, p.created_at
  FROM products p
  JOIN sellers s ON s.user_id = p.seller_id AND s.suspended_at IS NULL
  JOIN users u ON u.id = p.seller_id AND u.status = 'ACTIVE'
  WHERE p.status = 'ACTIVE' AND p.hidden_at IS NULL
    AND (p_seller_id IS NULL OR p.seller_id = p_seller_id)
    AND (p_category IS NULL OR p.category = p_category)
    AND (v_query IS NULL OR strpos(lower(p.name), v_query) > 0 OR strpos(lower(s.shop_name), v_query) > 0)
    AND (p.created_at, p.id) < (c.cursor_time, c.cursor_id)
    AND EXISTS (SELECT 1 FROM product_media pm JOIN media_assets ma ON ma.id = pm.media_id
                WHERE pm.product_id = p.id AND ma.status = 'READY')
    AND NOT fn__is_blocked_either_way(p_viewer_id, p.seller_id)
  ORDER BY p.created_at DESC, p.id DESC
  LIMIT c.page_limit;
END $$;
-- @end-function

-- @function shops/fn_get_shop.sql
-- GET /shops/:sellerId (App Flow §16.9 step 5, §16.10): a seller's shop card for their profile and
-- Shop tab: the shop's name, category and region, the delivery fee per order, pick-up, and how many
-- products are on sale. Not a seller, a suspended shop or account, or a block either way: JA404
-- SHOP_NOT_FOUND. The seller always sees their own (suspended = true while Kidili has suspended it).
CREATE OR REPLACE FUNCTION fn_get_shop(p_viewer_id uuid, p_seller_id uuid)
RETURNS TABLE (
  seller_id uuid, username citext, display_name varchar, avatar_key text, is_verified boolean,
  shop_name varchar, category shop_category, region varchar, delivery_fee_tzs bigint, offers_pickup boolean,
  products_on_sale int, is_mine boolean, suspended boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  IF NOT EXISTS (
    SELECT 1 FROM sellers s JOIN users u ON u.id = s.user_id
    WHERE s.user_id = p_seller_id
      AND (p_seller_id = p_viewer_id
           OR (s.suspended_at IS NULL AND u.status = 'ACTIVE' AND NOT fn__is_blocked_either_way(p_viewer_id, p_seller_id)))) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'SHOP_NOT_FOUND';
  END IF;

  RETURN QUERY
  SELECT u.id, u.username, u.display_name, av.object_key, u.is_verified,
         s.shop_name, s.category, s.region, s.delivery_fee_tzs, s.offers_pickup,
         (SELECT count(*)::int FROM products p WHERE p.seller_id = s.user_id AND fn__product_on_sale(p_viewer_id, p.id)),
         p_seller_id = p_viewer_id, s.suspended_at IS NOT NULL
  FROM sellers s
  JOIN users u ON u.id = s.user_id
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE s.user_id = p_seller_id;
END $$;
-- @end-function

-- @function shops/fn_set_product_paused.sql
-- POST /products/:id/pause · /resume (BR-SH-04, My shop): the seller takes a product off sale for
-- now, or puts it back. Allowed while the shop is suspended (it is off sale anyway). Pausing a paused
-- product, or resuming an active one, changes nothing. Deleted or someone else's: JA404.
CREATE OR REPLACE FUNCTION fn_set_product_paused(p_viewer_id uuid, p_product_id uuid, p_paused boolean)
RETURNS TABLE (product_id uuid, status product_status)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_selling(p_viewer_id, false);

  UPDATE products p SET status = CASE WHEN p_paused THEN 'PAUSED' ELSE 'ACTIVE' END::product_status
  WHERE p.id = p_product_id AND p.seller_id = p_viewer_id AND p.status <> 'DELETED';
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'PRODUCT_NOT_FOUND';
  END IF;

  RETURN QUERY SELECT p.id, p.status FROM products p WHERE p.id = p_product_id;
END $$;
-- @end-function

-- @function shops/fn_update_product.sql
-- PUT /products/:id (BR-SH-04, App Flow §16.9 step 3, Edit product): the whole product again, as
-- New product sends it (fn_create_product's rules). Photos kept stay, new ones are processed, the
-- ones left out are deleted; options keep their ids (fn__save_product_parts). Only the seller, with
-- a shop that is not suspended; a deleted product, or someone else's, is JA404 PRODUCT_NOT_FOUND.
-- A product an admin hid stays hidden after an edit.
CREATE OR REPLACE FUNCTION fn_update_product(
  p_viewer_id      uuid,
  p_product_id     uuid,
  p_name           text,
  p_category       shop_category,
  p_description    text,
  p_price_tzs      bigint,
  p_pickup_allowed boolean,
  p_media_ids      uuid[],
  p_options        jsonb)
RETURNS TABLE (product_id uuid, media_to_process uuid[])
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_name  text := btrim(p_name);
  v_desc  text := NULLIF(btrim(p_description), '');
  v_media uuid[];
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_selling(p_viewer_id, true);

  PERFORM 1 FROM products p WHERE p.id = p_product_id AND p.seller_id = p_viewer_id AND p.status <> 'DELETED'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'PRODUCT_NOT_FOUND';
  END IF;

  IF length(v_name) IS NULL OR length(v_name) NOT BETWEEN 2 AND 80 OR p_category IS NULL
     OR length(v_desc) > 2000 OR p_price_tzs IS NULL OR p_price_tzs NOT BETWEEN 100 AND 100000000
     OR p_pickup_allowed IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'PRODUCT_INVALID';
  END IF;

  UPDATE products p SET name = v_name, category = p_category, description = v_desc, price_tzs = p_price_tzs,
         pickup_allowed = p_pickup_allowed
  WHERE p.id = p_product_id;
  v_media := fn__save_product_parts(p_viewer_id, p_product_id, p_media_ids, p_options);

  RETURN QUERY SELECT p_product_id, v_media;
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
