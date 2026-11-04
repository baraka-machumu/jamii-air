-- Increment K, stage K4.2 2026-11-04 (BRS §6.3, BR-UD-01…11, D-18, Schema §26): Udaku rooms.
-- A room has one host who posts (text, photos, one video, a poll); members join, react with one
-- of six reactions, vote, mute and read. Reports and admin actions reach rooms and room posts;
-- an admin alone sets the verified mark on a room or an account.

-- CreateEnum
CREATE TYPE "room_topic" AS ENUM ('NEWS', 'ENTERTAINMENT', 'MUSIC', 'SPORTS', 'BUSINESS', 'FASHION', 'FOOD', 'TECH', 'FAITH', 'EDUCATION', 'COMMUNITY', 'OTHER');

-- CreateEnum
CREATE TYPE "room_post_kind" AS ENUM ('TEXT', 'PHOTO', 'VIDEO', 'POLL');

-- CreateEnum
CREATE TYPE "room_reaction" AS ENUM ('LOVE', 'FIRE', 'LAUGH', 'WOW', 'SAD', 'CLAP');

-- AlterTable
ALTER TABLE "moderation_actions" ADD COLUMN     "target_room_id" UUID,
ADD COLUMN     "target_room_post_id" UUID;

-- AlterTable
ALTER TABLE "reports" ADD COLUMN     "target_room_id" UUID,
ADD COLUMN     "target_room_post_id" UUID;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "is_verified" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "rooms" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "host_id" UUID NOT NULL,
    "name" CITEXT NOT NULL,
    "about" VARCHAR(300),
    "topic" "room_topic" NOT NULL,
    "avatar_media_id" UUID,
    "is_listed" BOOLEAN NOT NULL DEFAULT true,
    "is_verified" BOOLEAN NOT NULL DEFAULT false,
    "member_count" INTEGER NOT NULL DEFAULT 0,
    "post_count" INTEGER NOT NULL DEFAULT 0,
    "last_post_id" UUID,
    "last_post_at" TIMESTAMPTZ,
    "closed_at" TIMESTAMPTZ,
    "closed_reason" VARCHAR(500),
    "deleted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "room_members" (
    "room_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "joined_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "left_at" TIMESTAMPTZ,
    "banned_at" TIMESTAMPTZ,
    "muted" BOOLEAN NOT NULL DEFAULT false,
    "read_up_to" UUID,
    "last_pushed_at" TIMESTAMPTZ,

    CONSTRAINT "room_members_pkey" PRIMARY KEY ("room_id","user_id")
);

-- CreateTable
CREATE TABLE "room_posts" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "room_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "kind" "room_post_kind" NOT NULL,
    "body" VARCHAR(2000),
    "status" "post_status" NOT NULL DEFAULT 'PROCESSING',
    "reaction_count" INTEGER NOT NULL DEFAULT 0,
    "reaction_counts" JSONB NOT NULL DEFAULT '{}',
    "vote_count" INTEGER NOT NULL DEFAULT 0,
    "view_count" INTEGER NOT NULL DEFAULT 0,
    "published_at" TIMESTAMPTZ,
    "hidden_at" TIMESTAMPTZ,
    "hidden_reason" VARCHAR(500),
    "deleted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "room_posts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "room_post_media" (
    "room_post_id" UUID NOT NULL,
    "media_id" UUID NOT NULL,
    "position" SMALLINT NOT NULL DEFAULT 0,

    CONSTRAINT "room_post_media_pkey" PRIMARY KEY ("room_post_id","position")
);

-- CreateTable
CREATE TABLE "room_reactions" (
    "room_post_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "reaction" "room_reaction" NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "room_reactions_pkey" PRIMARY KEY ("room_post_id","user_id")
);

-- CreateTable
CREATE TABLE "room_poll_options" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "room_post_id" UUID NOT NULL,
    "position" SMALLINT NOT NULL,
    "label" VARCHAR(80) NOT NULL,
    "vote_count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "room_poll_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "room_poll_votes" (
    "room_post_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "option_id" UUID NOT NULL,
    "voted_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "room_poll_votes_pkey" PRIMARY KEY ("room_post_id","user_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "rooms_avatar_media_id_key" ON "rooms"("avatar_media_id");

-- CreateIndex
CREATE INDEX "rooms_host_id_idx" ON "rooms"("host_id");

-- CreateIndex
CREATE INDEX "room_members_user_id_idx" ON "room_members"("user_id");

-- CreateIndex
CREATE INDEX "room_posts_room_id_id_idx" ON "room_posts"("room_id", "id" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "room_post_media_media_id_key" ON "room_post_media"("media_id");

-- CreateIndex
CREATE INDEX "room_reactions_user_id_idx" ON "room_reactions"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "room_poll_options_room_post_id_position_key" ON "room_poll_options"("room_post_id", "position");

-- CreateIndex
CREATE INDEX "room_poll_votes_user_id_idx" ON "room_poll_votes"("user_id");

-- CreateIndex
CREATE INDEX "room_poll_votes_option_id_idx" ON "room_poll_votes"("option_id");

-- CreateIndex
CREATE INDEX "reports_target_room_id_idx" ON "reports"("target_room_id");

-- CreateIndex
CREATE INDEX "reports_target_room_post_id_idx" ON "reports"("target_room_post_id");

-- AddForeignKey
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_host_id_fkey" FOREIGN KEY ("host_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_avatar_media_id_fkey" FOREIGN KEY ("avatar_media_id") REFERENCES "media_assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_members" ADD CONSTRAINT "room_members_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_members" ADD CONSTRAINT "room_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_posts" ADD CONSTRAINT "room_posts_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_posts" ADD CONSTRAINT "room_posts_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_post_media" ADD CONSTRAINT "room_post_media_room_post_id_fkey" FOREIGN KEY ("room_post_id") REFERENCES "room_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_post_media" ADD CONSTRAINT "room_post_media_media_id_fkey" FOREIGN KEY ("media_id") REFERENCES "media_assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_reactions" ADD CONSTRAINT "room_reactions_room_post_id_fkey" FOREIGN KEY ("room_post_id") REFERENCES "room_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_reactions" ADD CONSTRAINT "room_reactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_poll_options" ADD CONSTRAINT "room_poll_options_room_post_id_fkey" FOREIGN KEY ("room_post_id") REFERENCES "room_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_poll_votes" ADD CONSTRAINT "room_poll_votes_room_post_id_fkey" FOREIGN KEY ("room_post_id") REFERENCES "room_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_poll_votes" ADD CONSTRAINT "room_poll_votes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_poll_votes" ADD CONSTRAINT "room_poll_votes_option_id_fkey" FOREIGN KEY ("option_id") REFERENCES "room_poll_options"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_target_room_id_fkey" FOREIGN KEY ("target_room_id") REFERENCES "rooms"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_target_room_post_id_fkey" FOREIGN KEY ("target_room_post_id") REFERENCES "room_posts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_target_room_id_fkey" FOREIGN KEY ("target_room_id") REFERENCES "rooms"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_target_room_post_id_fkey" FOREIGN KEY ("target_room_post_id") REFERENCES "room_posts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ───────────── Constraints, indexes, triggers (Schema §5, §9; raw SQL) ─────────────

-- BR-UD-01: a name of 2–60 characters, unique among a host's rooms that are not deleted.
ALTER TABLE rooms ADD CONSTRAINT rooms_name_len CHECK (length(btrim(name::text)) BETWEEN 2 AND 60);
ALTER TABLE rooms ADD CONSTRAINT rooms_about_len CHECK (about IS NULL OR length(btrim(about)) BETWEEN 1 AND 300);
ALTER TABLE rooms ADD CONSTRAINT rooms_counts_nonneg CHECK (member_count >= 0 AND post_count >= 0);
ALTER TABLE rooms ADD CONSTRAINT rooms_closed_has_reason CHECK ((closed_at IS NULL) = (closed_reason IS NULL));
CREATE UNIQUE INDEX rooms_host_name_key ON rooms (host_id, name) WHERE deleted_at IS NULL;
-- Rooms to join (BR-UD-07): listed, open rooms, most members first.
CREATE INDEX rooms_discover_idx ON rooms (member_count DESC, id DESC)
  WHERE is_listed AND closed_at IS NULL AND deleted_at IS NULL;
CREATE INDEX rooms_name_trgm_idx ON rooms USING gin ((name::text) gin_trgm_ops) WHERE deleted_at IS NULL;

CREATE INDEX room_members_active_idx ON room_members (room_id) WHERE left_at IS NULL AND banned_at IS NULL;

-- What each kind of post carries (BR-UD-02). Media and poll options live in their own tables;
-- fn_create_room_post checks them.
ALTER TABLE room_posts ADD CONSTRAINT room_posts_body_len CHECK (body IS NULL OR length(btrim(body)) BETWEEN 1 AND 2000);
ALTER TABLE room_posts ADD CONSTRAINT room_posts_body_needed CHECK (kind::text NOT IN ('TEXT', 'POLL') OR body IS NOT NULL OR deleted_at IS NOT NULL);
ALTER TABLE room_posts ADD CONSTRAINT room_posts_counts_nonneg CHECK (reaction_count >= 0 AND vote_count >= 0 AND view_count >= 0);
CREATE INDEX room_posts_published_idx ON room_posts (room_id, id DESC) WHERE status = 'PUBLISHED';

ALTER TABLE room_poll_options ADD CONSTRAINT room_poll_options_label_len CHECK (length(btrim(label)) BETWEEN 1 AND 80);
ALTER TABLE room_poll_options ADD CONSTRAINT room_poll_options_position CHECK (position BETWEEN 0 AND 3);
ALTER TABLE room_poll_options ADD CONSTRAINT room_poll_options_votes_nonneg CHECK (vote_count >= 0);

-- A room post may carry a video, as a post or a story can (BR-UD-02).
ALTER TABLE media_assets DROP CONSTRAINT media_assets_video_is_post;
ALTER TABLE media_assets ADD CONSTRAINT media_assets_video_is_post CHECK (
  kind::text <> 'VIDEO' OR purpose::text IN ('POST', 'STORY', 'ROOM_POST'));

-- A report names exactly one kind of target (BR-UD-09 adds rooms and room posts).
ALTER TABLE reports DROP CONSTRAINT reports_target;
ALTER TABLE reports ADD CONSTRAINT reports_target CHECK (
  (target_type = 'USER'      AND num_nonnulls(target_post_id, target_comment_id, target_story_id, target_message_id, target_room_id, target_room_post_id) = 0) OR
  (target_type = 'POST'      AND num_nonnulls(target_comment_id, target_story_id, target_message_id, target_room_id, target_room_post_id) = 0) OR
  (target_type = 'COMMENT'   AND num_nonnulls(target_post_id, target_story_id, target_message_id, target_room_id, target_room_post_id) = 0) OR
  (target_type = 'STORY'     AND num_nonnulls(target_post_id, target_comment_id, target_message_id, target_room_id, target_room_post_id) = 0) OR
  (target_type = 'MESSAGE'   AND num_nonnulls(target_post_id, target_comment_id, target_story_id, target_room_id, target_room_post_id) = 0) OR
  (target_type = 'ROOM'      AND num_nonnulls(target_post_id, target_comment_id, target_story_id, target_message_id, target_room_post_id) = 0) OR
  (target_type = 'ROOM_POST' AND num_nonnulls(target_post_id, target_comment_id, target_story_id, target_message_id, target_room_id) = 0));

DROP INDEX reports_open_dedupe;
CREATE UNIQUE INDEX reports_open_dedupe
  ON reports (reporter_id, target_type,
              COALESCE(target_post_id, target_comment_id, target_story_id, target_message_id, target_room_id,
                       target_room_post_id, reported_user_id))
  WHERE status IN ('OPEN', 'REVIEWING');

CREATE TRIGGER rooms_touch_updated_at BEFORE UPDATE ON rooms
  FOR EACH ROW EXECUTE FUNCTION fn__touch_updated_at();

-- The room tables have no grant at all: only procedures.

-- New columns in RETURNS TABLE need the old versions dropped first (the grants block below puts
-- EXECUTE back): fn_admin_list_reports gains the room targets, fn_complete_media_processing a
-- room post, fn_get_profile and fn_admin_get_user the verified mark.
DROP FUNCTION fn_admin_list_reports(uuid, report_status[], report_target_type, timestamptz, uuid, int);
DROP FUNCTION fn_complete_media_processing(uuid, int, int, text, jsonb, int);
DROP FUNCTION fn_get_profile(uuid, text);
DROP FUNCTION fn_admin_get_user(uuid, uuid);

-- @function admin/fn_admin_get_report.sql
-- GET /admin/reports/:id (App Flow §15.4): the report, a preview of the target (including hidden
-- or deleted content), other reports on the same target and the reported user's moderation
-- history. Opening an OPEN report moves it to REVIEWING. A story's preview carries its media, kept
-- while the report is open even after the story has ended (fn_maint_expire_stories; BR-ST-08).
-- A message comes with only the 10 messages before it in that chat, oldest first: the admin sees
-- what was reported and its context, never the whole conversation (BR-CH-08, BR-CH-09). A room
-- or a room post comes with what the room page needs to judge it (BR-UD-09, Kidili K4.2).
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
           ELSE jsonb_build_object('userId', ru.id, 'bio', ru.bio, 'postCount', ru.post_count)
         END,
         COALESCE((
           SELECT jsonb_agg(jsonb_build_object('reportId', o.id, 'status', o.status, 'reason', o.reason,
                    'reporterUsername', ou.username, 'createdAt', o.created_at) ORDER BY o.created_at DESC)
           FROM reports o JOIN users ou ON ou.id = o.reporter_id
           WHERE o.id <> r.id AND o.target_type = r.target_type
             AND COALESCE(o.target_post_id, o.target_comment_id, o.target_story_id, o.target_message_id, o.target_room_id,
                          o.target_room_post_id, o.reported_user_id)
               = COALESCE(r.target_post_id, r.target_comment_id, r.target_story_id, r.target_message_id, r.target_room_id,
                          r.target_room_post_id, r.reported_user_id)), '[]'::jsonb),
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

-- @function admin/fn_admin_get_room.sql
-- GET /admin/rooms/:id (App Flow §16.11, Udaku rooms): a room with its host, its latest 50 posts
-- in any state (hidden and deleted ones too, with media and poll results), the open reports on
-- it or its posts, and the moderation actions taken on it or its posts, newest first.
CREATE OR REPLACE FUNCTION fn_admin_get_room(p_admin_id uuid, p_room_id uuid)
RETURNS TABLE (
  room_id uuid, name citext, about varchar, topic room_topic, avatar_key text, is_listed boolean,
  is_verified boolean, member_count int, post_count int, closed_at timestamptz, closed_reason varchar,
  deleted_at timestamptz, created_at timestamptz,
  host_id uuid, host_username citext, host_display_name varchar, host_status user_status, host_is_verified boolean,
  posts jsonb, open_reports jsonb, moderation_history jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  IF NOT EXISTS (SELECT 1 FROM rooms r WHERE r.id = p_room_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ROOM_NOT_FOUND';
  END IF;

  RETURN QUERY
  SELECT r.id, r.name, r.about, r.topic, av.object_key, r.is_listed, r.is_verified, r.member_count,
         r.post_count, r.closed_at, r.closed_reason, r.deleted_at, r.created_at,
         h.id, h.username, h.display_name, h.status, h.is_verified,
         COALESCE((
           SELECT jsonb_agg(x.item ORDER BY x.id DESC) FROM (
             SELECT p.id, jsonb_build_object('roomPostId', p.id, 'kind', p.kind, 'body', p.body, 'status', p.status,
                      'reactionCount', p.reaction_count, 'viewCount', p.view_count, 'createdAt', p.created_at,
                      'hiddenAt', p.hidden_at, 'hiddenReason', p.hidden_reason, 'deletedAt', p.deleted_at,
                      'media', COALESCE(fn__room_post_media(p.id), '[]'::jsonb),
                      'poll', fn__room_poll(NULL, p.id, true)) AS item
             FROM room_posts p WHERE p.room_id = r.id
             ORDER BY p.id DESC LIMIT 50) x), '[]'::jsonb),
         COALESCE((
           SELECT jsonb_agg(jsonb_build_object('reportId', o.id, 'targetType', o.target_type, 'reason', o.reason,
                    'roomPostId', o.target_room_post_id, 'reporterUsername', ou.username, 'createdAt', o.created_at)
                    ORDER BY o.created_at)
           FROM reports o
           JOIN users ou ON ou.id = o.reporter_id
           LEFT JOIN room_posts op ON op.id = o.target_room_post_id
           WHERE o.status IN ('OPEN', 'REVIEWING') AND (o.target_room_id = r.id OR op.room_id = r.id)), '[]'::jsonb),
         COALESCE((
           SELECT jsonb_agg(x.item ORDER BY x.created_at DESC) FROM (
             SELECT m.created_at, jsonb_build_object('action', m.action, 'note', m.note, 'adminName', a.display_name,
                      'roomPostId', m.target_room_post_id, 'createdAt', m.created_at) AS item
             FROM moderation_actions m
             JOIN admin_users a ON a.id = m.admin_id
             LEFT JOIN room_posts mp ON mp.id = m.target_room_post_id
             WHERE m.target_room_id = r.id OR mp.room_id = r.id
             ORDER BY m.created_at DESC LIMIT 30) x), '[]'::jsonb)
  FROM rooms r
  JOIN users h ON h.id = r.host_id
  LEFT JOIN media_variants av ON av.media_id = r.avatar_media_id AND av.variant = 'AVATAR_M'
  WHERE r.id = p_room_id;
END $$;
-- @end-function

-- @function admin/fn_admin_get_user.sql
-- GET /admin/users/:id (App Flow §15.5): account, status history fields, recent posts (any status),
-- reports against the user and moderation history. Never the date of birth or hashes.
-- is_private (BR-PR-06) is shown, not enforced: moderators see every account's content.
-- is_verified: the mark only an admin sets (BR-UD-11).
CREATE OR REPLACE FUNCTION fn_admin_get_user(p_admin_id uuid, p_user_id uuid)
RETURNS TABLE (
  user_id uuid, username citext, display_name varchar, bio varchar, email citext, status user_status,
  avatar_m_key text, locale varchar, post_count int, follower_count int, following_count int,
  invite_code varchar, suspended_at timestamptz, deletion_requested_at timestamptz,
  last_active_at timestamptz, created_at timestamptz, reports_filed int, active_sessions int,
  recent_posts jsonb, reports_against jsonb, moderation_history jsonb, is_private boolean, is_verified boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  IF NOT EXISTS (SELECT 1 FROM users u WHERE u.id = p_user_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'USER_NOT_FOUND';
  END IF;

  RETURN QUERY
  SELECT u.id, u.username, u.display_name, u.bio, u.email, u.status, av.object_key, u.locale,
         u.post_count, u.follower_count, u.following_count, i.code,
         u.suspended_at, u.deletion_requested_at, u.last_active_at, u.created_at,
         (SELECT count(*)::int FROM reports r WHERE r.reporter_id = u.id),
         (SELECT count(DISTINCT t.family_id)::int FROM refresh_tokens t
          WHERE t.user_id = u.id AND t.revoked_at IS NULL AND t.expires_at > now()),
         COALESCE((
           SELECT jsonb_agg(x.item ORDER BY x.created_at DESC) FROM (
             SELECT p.created_at, jsonb_build_object('postId', p.id, 'status', p.status, 'caption', left(p.caption, 140),
                      'thumbKey', tv.object_key, 'likeCount', p.like_count, 'commentCount', p.comment_count,
                      'createdAt', p.created_at) AS item
             FROM posts p
             LEFT JOIN post_media pm ON pm.post_id = p.id AND pm.position = 0
             LEFT JOIN media_variants tv ON tv.media_id = pm.media_id AND tv.variant = 'THUMB'
             WHERE p.author_id = u.id
             ORDER BY p.created_at DESC LIMIT 30) x), '[]'::jsonb),
         COALESCE((
           SELECT jsonb_agg(x.item ORDER BY x.created_at DESC) FROM (
             SELECT r.created_at, jsonb_build_object('reportId', r.id, 'status', r.status, 'reason', r.reason,
                      'targetType', r.target_type, 'createdAt', r.created_at) AS item
             FROM reports r WHERE r.reported_user_id = u.id
             ORDER BY r.created_at DESC LIMIT 30) x), '[]'::jsonb),
         COALESCE((
           SELECT jsonb_agg(x.item ORDER BY x.created_at DESC) FROM (
             SELECT m.created_at, jsonb_build_object('action', m.action, 'note', m.note, 'adminName', a.display_name,
                      'postId', m.target_post_id, 'commentId', m.target_comment_id, 'createdAt', m.created_at) AS item
             FROM moderation_actions m JOIN admin_users a ON a.id = m.admin_id
             WHERE m.target_user_id = u.id
             ORDER BY m.created_at DESC LIMIT 30) x), '[]'::jsonb),
         u.is_private, u.is_verified
  FROM users u
  LEFT JOIN invite_codes i ON i.id = u.invite_code_id
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_M'
  WHERE u.id = p_user_id;
END $$;
-- @end-function

-- @function admin/fn_admin_list_reports.sql
-- GET /admin/reports?status=&type=&cursor= (BR-SF-03, moderation queue). Oldest first, so the
-- longest-waiting reports are handled first; cursor = the last row's (created_at, report_id).
-- p_statuses NULL = OPEN and REVIEWING. Admins see reporters and hidden content (AP-08). A story's
-- preview is its text and its thumbnail (BR-ST-08, Kidili K3.5); a message's, its text (BR-CH-08);
-- a room's, its name; a room post's, its text and first photo's thumbnail (BR-UD-09, Kidili K4.2).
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
  target_room_id uuid, target_room_post_id uuid, target_preview text, target_thumb_key text,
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
         r.target_room_id, r.target_room_post_id,
         (CASE r.target_type WHEN 'POST' THEN left(p.caption, 140)
                             WHEN 'COMMENT' THEN left(k.body, 140)
                             WHEN 'STORY' THEN st.text
                             WHEN 'MESSAGE' THEN COALESCE(left(msg.body, 140), CASE WHEN msg.kind = 'PHOTO' THEN '[photo]' END)
                             WHEN 'ROOM' THEN rm.name::text
                             WHEN 'ROOM_POST' THEN COALESCE(left(rp.body, 140), '[' || lower(rp.kind::text) || ']')
                             ELSE ru.display_name END)::text,
         COALESCE(tv.object_key, sv.object_key, rv.object_key),
         (SELECT count(*)::int FROM reports o
          WHERE o.status IN ('OPEN', 'REVIEWING') AND o.target_type = r.target_type
            AND COALESCE(o.target_post_id, o.target_comment_id, o.target_story_id, o.target_message_id, o.target_room_id,
                         o.target_room_post_id, o.reported_user_id)
              = COALESCE(r.target_post_id, r.target_comment_id, r.target_story_id, r.target_message_id, r.target_room_id,
                         r.target_room_post_id, r.reported_user_id))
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
  WHERE r.status = ANY (v_statuses)
    AND (p_target_type IS NULL OR r.target_type = p_target_type)
    AND (r.created_at, r.id) > (v_time, v_id)
  ORDER BY r.created_at, r.id
  LIMIT v_limit;
END $$;
-- @end-function

-- @function admin/fn_admin_list_rooms.sql
-- GET /admin/rooms?q=&state=&cursor= (App Flow §16.11, Udaku rooms): every room, newest first,
-- with its host, members and open reports (on the room or any of its posts). p_query matches the
-- name or the host's username; p_state OPEN, CLOSED or DELETED (null = all). Admins see unlisted,
-- closed and deleted rooms. Cursor: the last row's (created_at, room_id).
CREATE OR REPLACE FUNCTION fn_admin_list_rooms(
  p_admin_id    uuid,
  p_query       text        DEFAULT NULL,
  p_state       text        DEFAULT NULL,
  p_cursor_time timestamptz DEFAULT NULL,
  p_cursor_id   uuid        DEFAULT NULL,
  p_limit       int         DEFAULT 20)
RETURNS TABLE (
  room_id uuid, name citext, topic room_topic, avatar_key text, is_listed boolean, is_verified boolean,
  member_count int, post_count int, closed_at timestamptz, deleted_at timestamptz, created_at timestamptz,
  host_id uuid, host_username citext, open_reports int)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c       record := fn__cursor(p_cursor_time, p_cursor_id, p_limit);
  v_query text   := lower(NULLIF(btrim(p_query), ''));
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);

  RETURN QUERY
  SELECT r.id, r.name, r.topic, av.object_key, r.is_listed, r.is_verified, r.member_count, r.post_count,
         r.closed_at, r.deleted_at, r.created_at, h.id, h.username,
         (SELECT count(*)::int FROM reports o
          LEFT JOIN room_posts op ON op.id = o.target_room_post_id
          WHERE o.status IN ('OPEN', 'REVIEWING') AND (o.target_room_id = r.id OR op.room_id = r.id))
  FROM rooms r
  JOIN users h ON h.id = r.host_id
  LEFT JOIN media_variants av ON av.media_id = r.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE (v_query IS NULL OR strpos(lower(r.name::text), v_query) > 0 OR strpos(lower(h.username::text), v_query) > 0)
    AND (p_state IS NULL
         OR (p_state = 'OPEN' AND r.closed_at IS NULL AND r.deleted_at IS NULL)
         OR (p_state = 'CLOSED' AND r.closed_at IS NOT NULL AND r.deleted_at IS NULL)
         OR (p_state = 'DELETED' AND r.deleted_at IS NOT NULL))
    AND (r.created_at, r.id) < (c.cursor_time, c.cursor_id)
  ORDER BY r.created_at DESC, r.id DESC
  LIMIT c.page_limit;
END $$;
-- @end-function

-- @function admin/fn_admin_set_room_closed.sql
-- POST /admin/rooms/:id/close · /reopen (BR-UD-09). Close: the room's posts are gone for everyone
-- and nobody can join; members see "This room was closed for breaking the rules" and the host
-- also the reason (the note), which is how they are told why. Reopen puts it back as it was. A
-- deleted room is JA409 INVALID_STATE, as is closing a closed room or reopening an open one.
-- Logged in moderation_actions; closes p_report_id if given.
CREATE OR REPLACE FUNCTION fn_admin_set_room_closed(
  p_admin_id uuid, p_room_id uuid, p_closed boolean, p_note text, p_report_id uuid DEFAULT NULL)
RETURNS TABLE (room_id uuid, closed boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  r rooms%ROWTYPE;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  PERFORM fn__require_note(p_note);

  SELECT * INTO r FROM rooms x WHERE x.id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ROOM_NOT_FOUND';
  ELSIF r.deleted_at IS NOT NULL OR (r.closed_at IS NOT NULL) = p_closed THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;

  UPDATE rooms x SET closed_at = CASE WHEN p_closed THEN now() END,
                     closed_reason = CASE WHEN p_closed THEN btrim(p_note) END
  WHERE x.id = p_room_id;

  PERFORM fn__close_report(p_report_id, p_admin_id);
  INSERT INTO moderation_actions (admin_id, action, report_id, target_user_id, target_room_id, note)
  VALUES (p_admin_id, CASE WHEN p_closed THEN 'CLOSE_ROOM' ELSE 'REOPEN_ROOM' END::moderation_action_type,
          p_report_id, r.host_id, p_room_id, btrim(p_note));

  RETURN QUERY SELECT p_room_id, p_closed;
END $$;
-- @end-function

-- @function admin/fn_admin_set_room_post_hidden.sql
-- POST /admin/room-posts/:id/hide · /unhide (BR-UD-09). Hide: PUBLISHED → HIDDEN, gone for every
-- member; the host still sees it in the room with the reason (the note), which is how they are
-- told why. Unhide: HIDDEN → PUBLISHED. The room's post count follows. Logged in
-- moderation_actions; closes p_report_id if given.
CREATE OR REPLACE FUNCTION fn_admin_set_room_post_hidden(
  p_admin_id uuid, p_room_post_id uuid, p_hidden boolean, p_note text, p_report_id uuid DEFAULT NULL)
RETURNS TABLE (room_post_id uuid, status post_status)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  p room_posts%ROWTYPE;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  PERFORM fn__require_note(p_note);

  SELECT * INTO p FROM room_posts x WHERE x.id = p_room_post_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ROOM_POST_NOT_FOUND';
  ELSIF p.status <> (CASE WHEN p_hidden THEN 'PUBLISHED' ELSE 'HIDDEN' END)::post_status THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;

  IF p_hidden THEN
    UPDATE room_posts x SET status = 'HIDDEN', hidden_at = now(), hidden_reason = btrim(p_note) WHERE x.id = p_room_post_id;
    UPDATE rooms r SET post_count = r.post_count - 1 WHERE r.id = p.room_id;
  ELSE
    UPDATE room_posts x SET status = 'PUBLISHED', hidden_at = NULL, hidden_reason = NULL WHERE x.id = p_room_post_id;
    UPDATE rooms r SET post_count = r.post_count + 1 WHERE r.id = p.room_id;
  END IF;

  PERFORM fn__close_report(p_report_id, p_admin_id);
  INSERT INTO moderation_actions (admin_id, action, report_id, target_user_id, target_room_post_id, note)
  VALUES (p_admin_id, CASE WHEN p_hidden THEN 'HIDE_ROOM_POST' ELSE 'UNHIDE_ROOM_POST' END::moderation_action_type,
          p_report_id, p.author_id, p_room_post_id, btrim(p_note));

  RETURN QUERY SELECT p_room_post_id, CASE WHEN p_hidden THEN 'HIDDEN' ELSE 'PUBLISHED' END::post_status;
END $$;
-- @end-function

-- @function admin/fn_admin_set_room_verified.sql
-- POST /admin/rooms/:id/verify · /unverify (BR-UD-11, Q-K6): only an admin gives or removes a
-- room's verified mark; nobody can ask for it in the app. Idempotent. Logged in moderation_actions.
CREATE OR REPLACE FUNCTION fn_admin_set_room_verified(p_admin_id uuid, p_room_id uuid, p_verified boolean, p_note text)
RETURNS TABLE (room_id uuid, is_verified boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_host uuid;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  PERFORM fn__require_note(p_note);

  UPDATE rooms x SET is_verified = p_verified WHERE x.id = p_room_id AND x.deleted_at IS NULL
  RETURNING x.host_id INTO v_host;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ROOM_NOT_FOUND';
  END IF;

  INSERT INTO moderation_actions (admin_id, action, target_user_id, target_room_id, note)
  VALUES (p_admin_id, CASE WHEN p_verified THEN 'VERIFY_ROOM' ELSE 'UNVERIFY_ROOM' END::moderation_action_type,
          v_host, p_room_id, btrim(p_note));

  RETURN QUERY SELECT p_room_id, p_verified;
END $$;
-- @end-function

-- @function admin/fn_admin_set_user_verified.sql
-- POST /admin/users/:id/verify · /unverify (BR-UD-11, Q-K6): only an admin gives or removes an
-- account's verified mark (User detail). Idempotent. Logged in moderation_actions.
CREATE OR REPLACE FUNCTION fn_admin_set_user_verified(p_admin_id uuid, p_user_id uuid, p_verified boolean, p_note text)
RETURNS TABLE (user_id uuid, is_verified boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  PERFORM fn__require_note(p_note);

  UPDATE users u SET is_verified = p_verified WHERE u.id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'USER_NOT_FOUND';
  END IF;

  INSERT INTO moderation_actions (admin_id, action, target_user_id, note)
  VALUES (p_admin_id, CASE WHEN p_verified THEN 'VERIFY_USER' ELSE 'UNVERIFY_USER' END::moderation_action_type,
          p_user_id, btrim(p_note));

  RETURN QUERY SELECT p_user_id, p_verified;
END $$;
-- @end-function

-- @function maintenance/fn_maint_purge_deleted_accounts.sql
-- Daily 03:30 (BR-AC-08, Schema §11): erases accounts that have been PENDING_DELETION for over
-- 30 days. First fixes the counters the account still contributes to other users and posts
-- (follows, likes, visible comments, video views, room members, reactions and votes), queues every
-- object under users/{id}/ for deletion, then deletes the user row; everything that belongs to the
-- user goes with it (foreign keys).
CREATE OR REPLACE FUNCTION fn_maint_purge_deleted_accounts(p_batch int DEFAULT 50)
RETURNS TABLE (processed int)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_ids uuid[];
BEGIN
  SELECT array_agg(s.id) INTO v_ids FROM (
    SELECT u.id FROM users u
    WHERE u.status = 'PENDING_DELETION' AND u.deletion_requested_at < now() - INTERVAL '30 days'
    ORDER BY u.deletion_requested_at
    LIMIT GREATEST(p_batch, 1)
    FOR UPDATE SKIP LOCKED
  ) s;

  IF v_ids IS NULL THEN
    RETURN QUERY SELECT 0; RETURN;
  END IF;

  -- Posts first, then users: the lock order every procedure uses (no deadlocks).
  -- Other people's posts lose the deleted users' likes, visible comments and views.
  UPDATE posts p SET like_count = p.like_count - d.n
  FROM (SELECT l.post_id AS id, count(*)::int AS n FROM likes l JOIN posts x ON x.id = l.post_id
        WHERE l.user_id = ANY (v_ids) AND NOT (x.author_id = ANY (v_ids))
        GROUP BY l.post_id) d
  WHERE p.id = d.id;
  UPDATE posts p SET comment_count = p.comment_count - d.n
  FROM (SELECT k.post_id AS id, count(*)::int AS n FROM comments k JOIN posts x ON x.id = k.post_id
        WHERE k.author_id = ANY (v_ids) AND NOT (x.author_id = ANY (v_ids))
          AND k.deleted_at IS NULL AND k.hidden_at IS NULL
        GROUP BY k.post_id) d
  WHERE p.id = d.id;
  UPDATE posts p SET view_count = p.view_count - d.n
  FROM (SELECT v.post_id AS id, count(*)::int AS n FROM post_views v JOIN posts x ON x.id = v.post_id
        WHERE v.viewer_id = ANY (v_ids) AND NOT (x.author_id = ANY (v_ids))
        GROUP BY v.post_id) d
  WHERE p.id = d.id;

  -- Other people's stories lose their views and likes (BR-ST-06).
  UPDATE stories s SET view_count = s.view_count - d.n, like_count = s.like_count - d.liked
  FROM (SELECT v.story_id AS id, count(*)::int AS n, count(v.liked_at)::int AS liked
        FROM story_views v JOIN stories x ON x.id = v.story_id
        WHERE v.viewer_id = ANY (v_ids) AND NOT (x.author_id = ANY (v_ids))
        GROUP BY v.story_id) d
  WHERE s.id = d.id;

  -- Other people's rooms lose the deleted users as members, and their posts the deleted users'
  -- reactions and poll votes (BR-UD-04/05). Their own rooms go with them (cascade).
  UPDATE rooms r SET member_count = r.member_count - d.n
  FROM (SELECT m.room_id AS id, count(*)::int AS n FROM room_members m JOIN rooms x ON x.id = m.room_id
        WHERE m.user_id = ANY (v_ids) AND NOT (x.host_id = ANY (v_ids))
          AND m.left_at IS NULL AND m.banned_at IS NULL
        GROUP BY m.room_id) d
  WHERE r.id = d.id;
  UPDATE room_posts p SET reaction_count = p.reaction_count - d.n, reaction_counts = d.counts
  FROM (SELECT a.id, a.n,
               COALESCE((SELECT jsonb_object_agg(g.reaction, g.k) FROM (
                 SELECT x.reaction, count(*)::int AS k FROM room_reactions x
                 WHERE x.room_post_id = a.id AND NOT (x.user_id = ANY (v_ids))
                 GROUP BY x.reaction) g), '{}'::jsonb) AS counts
        FROM (SELECT x.room_post_id AS id, count(*)::int AS n FROM room_reactions x JOIN room_posts y ON y.id = x.room_post_id
              WHERE x.user_id = ANY (v_ids) AND NOT (y.author_id = ANY (v_ids))
              GROUP BY x.room_post_id) a) d
  WHERE p.id = d.id;
  UPDATE room_poll_options o SET vote_count = o.vote_count - d.n
  FROM (SELECT v.option_id AS id, count(*)::int AS n FROM room_poll_votes v JOIN room_posts y ON y.id = v.room_post_id
        WHERE v.user_id = ANY (v_ids) AND NOT (y.author_id = ANY (v_ids))
        GROUP BY v.option_id) d
  WHERE o.id = d.id;
  UPDATE room_posts p SET vote_count = p.vote_count - d.n
  FROM (SELECT v.room_post_id AS id, count(*)::int AS n FROM room_poll_votes v JOIN room_posts y ON y.id = v.room_post_id
        WHERE v.user_id = ANY (v_ids) AND NOT (y.author_id = ANY (v_ids))
        GROUP BY v.room_post_id) d
  WHERE p.id = d.id;

  -- Their chats go with them (the conversation cascades); the other person's photos in those
  -- chats are queued for deletion too, since nothing will show them again (BR-CH-09).
  PERFORM fn__queue_media_deletion(ARRAY(
    SELECT x.media_id FROM messages x JOIN conversations c ON c.id = x.conversation_id
    WHERE x.media_id IS NOT NULL AND NOT (x.sender_id = ANY (v_ids))
      AND (c.user_a = ANY (v_ids) OR c.user_b = ANY (v_ids))));

  -- People the deleted users followed lose a follower; their followers follow one fewer.
  UPDATE users u SET follower_count = u.follower_count - d.n
  FROM (SELECT f.following_id AS id, count(*)::int AS n FROM follows f
        WHERE f.follower_id = ANY (v_ids) AND NOT (f.following_id = ANY (v_ids))
        GROUP BY f.following_id) d
  WHERE u.id = d.id;
  UPDATE users u SET following_count = u.following_count - d.n
  FROM (SELECT f.follower_id AS id, count(*)::int AS n FROM follows f
        WHERE f.following_id = ANY (v_ids) AND NOT (f.follower_id = ANY (v_ids))
        GROUP BY f.follower_id) d
  WHERE u.id = d.id;

  INSERT INTO pending_object_deletions (object_key, is_prefix)
  SELECT 'users/' || id || '/', true FROM unnest(v_ids) AS id;

  DELETE FROM users u WHERE u.id = ANY (v_ids);

  RETURN QUERY SELECT cardinality(v_ids);
END $$;
-- @end-function

-- @function media/fn_complete_media_processing.sql
-- Media worker, after sharp produced the variants (TRD §9). Stores the variants, marks the asset
-- READY and publishes its post once every media item of the post is READY (post_count + 1). A
-- story's media publishes the story, for 24 hours from now (BR-ST-02, Kidili K3.2). A room post
-- publishes once all its media is READY (BR-UD-02, Kidili K4.2); the worker then queues its push.
-- p_variants: [{ "variant": "FEED", "objectKey": "...", "width": 1080, "height": 1350,
--                "mimeType": "image/webp", "byteSize": 123456 }, ...]
-- p_duration_ms: video only (BR-CT-08), the length of the rendition that was produced. A CHECK
-- refuses it on an image and caps it at 65 s.
-- Safe to retry: a READY asset returns post_published = room_post_published = false. If the post was deleted while
-- processing, the variants just written are queued for deletion and nothing is published.
CREATE OR REPLACE FUNCTION fn_complete_media_processing(
  p_media_id uuid,
  p_width    int,
  p_height   int,
  p_blurhash text,
  p_variants jsonb,
  p_duration_ms int DEFAULT NULL)
RETURNS TABLE (post_id uuid, post_published boolean, author_id uuid, room_post_id uuid, room_post_published boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  m         media_assets%ROWTYPE;
  v_post_id uuid;
  v_room_post_id uuid;
  v_prefix  text;
  v_rows    int;
BEGIN
  SELECT * INTO m FROM media_assets a WHERE a.id = p_media_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'MEDIA_NOT_FOUND';
  END IF;

  SELECT pm.post_id INTO v_post_id FROM post_media pm WHERE pm.media_id = p_media_id;
  SELECT rm.room_post_id INTO v_room_post_id FROM room_post_media rm WHERE rm.media_id = p_media_id;

  IF m.status = 'DELETED' THEN
    PERFORM fn__queue_media_deletion(ARRAY[p_media_id]);
    RETURN QUERY SELECT v_post_id, false, m.owner_id, v_room_post_id, false; RETURN;
  ELSIF m.status = 'READY' THEN
    RETURN QUERY SELECT v_post_id, false, m.owner_id, v_room_post_id, false; RETURN;
  ELSIF m.status NOT IN ('UPLOADED', 'PROCESSING') THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;

  v_prefix := 'users/' || m.owner_id || '/media/' || m.id || '/';
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_variants) v WHERE NOT starts_with(v->>'objectKey', v_prefix)) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'INVALID_VARIANT_KEY';
  END IF;

  INSERT INTO media_variants (media_id, variant, object_key, width, height, mime_type, byte_size)
  SELECT p_media_id, v.variant::media_variant_type, v."objectKey", v.width, v.height, v."mimeType", v."byteSize"
  FROM jsonb_to_recordset(p_variants)
    AS v(variant text, "objectKey" text, width int, height int, "mimeType" text, "byteSize" int)
  ON CONFLICT (media_id, variant) DO UPDATE
    SET object_key = EXCLUDED.object_key, width = EXCLUDED.width, height = EXCLUDED.height,
        mime_type = EXCLUDED.mime_type, byte_size = EXCLUDED.byte_size;

  UPDATE media_assets a
  SET status = 'READY', width = p_width, height = p_height, blurhash = p_blurhash,
      duration_ms = COALESCE(p_duration_ms, a.duration_ms),
      failure_reason = NULL, processed_at = now()
  WHERE a.id = p_media_id;

  IF v_room_post_id IS NOT NULL THEN
    RETURN QUERY SELECT NULL::uuid, false, m.owner_id, v_room_post_id, fn__publish_room_post(v_room_post_id);
    RETURN;
  END IF;

  IF v_post_id IS NULL THEN
    UPDATE stories s SET status = 'PUBLISHED', published_at = now(), expires_at = now() + INTERVAL '24 hours'
    WHERE s.media_id = p_media_id AND s.status = 'PROCESSING';
    RETURN QUERY SELECT NULL::uuid, false, m.owner_id, NULL::uuid, false; RETURN;
  END IF;

  UPDATE posts p SET status = 'PUBLISHED', published_at = now()
  WHERE p.id = v_post_id AND p.status = 'PROCESSING'
    AND NOT EXISTS (SELECT 1 FROM post_media pm JOIN media_assets a ON a.id = pm.media_id
                    WHERE pm.post_id = v_post_id AND a.status <> 'READY');
  GET DIAGNOSTICS v_rows = ROW_COUNT;

  IF v_rows = 1 THEN
    UPDATE users u SET post_count = u.post_count + 1 WHERE u.id = m.owner_id;
  END IF;

  RETURN QUERY SELECT v_post_id, v_rows = 1, m.owner_id, NULL::uuid, false;
END $$;
-- @end-function

-- @function media/fn_fail_media_processing.sql
-- Media worker, when the decoded file is not a valid image or processing gave up (MD-03):
-- asset FAILED, and its post, story or room post (if still PROCESSING) FAILED. Returns who to tell.
CREATE OR REPLACE FUNCTION fn_fail_media_processing(p_media_id uuid, p_reason text)
RETURNS TABLE (post_id uuid, author_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  m         media_assets%ROWTYPE;
  v_post_id uuid;
BEGIN
  SELECT * INTO m FROM media_assets a WHERE a.id = p_media_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'MEDIA_NOT_FOUND';
  END IF;

  SELECT pm.post_id INTO v_post_id FROM post_media pm WHERE pm.media_id = p_media_id;

  IF m.status IN ('PENDING_UPLOAD', 'UPLOADED', 'PROCESSING') THEN
    UPDATE media_assets a SET status = 'FAILED', failure_reason = left(p_reason, 255) WHERE a.id = p_media_id;
    UPDATE posts p SET status = 'FAILED' WHERE p.id = v_post_id AND p.status = 'PROCESSING';
    UPDATE stories s SET status = 'FAILED' WHERE s.media_id = p_media_id AND s.status = 'PROCESSING';
    UPDATE room_posts rp SET status = 'FAILED'
    FROM room_post_media rm WHERE rm.media_id = p_media_id AND rp.id = rm.room_post_id AND rp.status = 'PROCESSING';
  END IF;

  RETURN QUERY SELECT v_post_id, m.owner_id;
END $$;
-- @end-function

-- @function notifications/fn_get_room_post_push.sql
-- Push worker, Udaku (BR-UD-06, App Flow §16.6 step 7; Kidili K4.2): one row per device of the
-- members to tell about a new room post, with what the push text needs. A member is told at most
-- once per room per 10 minutes — this call claims them (last_pushed_at), so a retry or a second
-- post inside the window sends nothing more; the rest shows as the room's unread count. Nobody
-- for a post that is not PUBLISHED, older than an hour, in a closed or deleted room or one whose
-- host is not ACTIVE; never the host, a member who left, was banned, muted the room, has read
-- the post already, is not ACTIVE, or is on either side of a block with the host.
CREATE OR REPLACE FUNCTION fn_get_room_post_push(p_room_post_id uuid)
RETURNS TABLE (
  room_id uuid, room_name citext, kind room_post_kind, body varchar,
  recipient_id uuid, recipient_locale varchar, expo_push_token varchar, device_locale varchar)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  p room_posts%ROWTYPE;
  r rooms%ROWTYPE;
BEGIN
  SELECT * INTO p FROM room_posts x
  WHERE x.id = p_room_post_id AND x.status = 'PUBLISHED' AND x.published_at > now() - INTERVAL '1 hour';
  IF NOT FOUND THEN
    RETURN;
  END IF;
  SELECT x.* INTO r FROM rooms x JOIN users h ON h.id = x.host_id AND h.status = 'ACTIVE'
  WHERE x.id = p.room_id AND x.closed_at IS NULL AND x.deleted_at IS NULL;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH claimed AS (
    UPDATE room_members m SET last_pushed_at = now()
    FROM users u
    WHERE m.room_id = r.id AND u.id = m.user_id AND u.status = 'ACTIVE' AND m.user_id <> r.host_id
      AND m.left_at IS NULL AND m.banned_at IS NULL AND NOT m.muted
      AND (m.read_up_to IS NULL OR m.read_up_to < p.id)
      AND (m.last_pushed_at IS NULL OR m.last_pushed_at < now() - INTERVAL '10 minutes')
      AND NOT fn__is_blocked_either_way(m.user_id, r.host_id)
    RETURNING m.user_id, u.locale
  )
  SELECT r.id, r.name, p.kind, left(p.body, 140)::varchar, c.user_id, c.locale, d.expo_push_token, d.locale
  FROM claimed c
  JOIN device_push_tokens d ON d.user_id = c.user_id
  ORDER BY c.user_id, d.installation_id;
END $$;
-- @end-function

-- @function rooms/fn__assert_room_host.sql
-- The room, when the viewer may open it and is its host (BR-UD-02, BR-UD-10). p_open_only: the
-- action needs an open room (posting, editing) and a closed one is JA409 ROOM_CLOSED. Someone
-- else's room is JA403 NOT_ROOM_HOST.
CREATE OR REPLACE FUNCTION fn__assert_room_host(p_viewer_id uuid, p_room_id uuid, p_open_only boolean)
RETURNS rooms
LANGUAGE plpgsql STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  r rooms%ROWTYPE;
BEGIN
  r := fn__assert_room_visible(p_viewer_id, p_room_id);
  IF r.host_id <> p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA403', MESSAGE = 'NOT_ROOM_HOST';
  END IF;
  IF p_open_only AND r.closed_at IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'ROOM_CLOSED';
  END IF;
  RETURN r;
END $$;
-- @end-function

-- @function rooms/fn__assert_room_member.sql
-- A member's action on a room post (react, vote; BR-UD-04/05): the post is PUBLISHED in an open
-- room the viewer may open (JA404 ROOM_POST_NOT_FOUND otherwise), and the viewer is a member
-- (JA403 NOT_A_MEMBER). Returns the post's room id.
CREATE OR REPLACE FUNCTION fn__assert_room_member(p_viewer_id uuid, p_room_post_id uuid)
RETURNS uuid
LANGUAGE plpgsql STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_room_id uuid;
  r         rooms%ROWTYPE;
BEGIN
  SELECT p.room_id INTO v_room_id FROM room_posts p WHERE p.id = p_room_post_id AND p.status = 'PUBLISHED';
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ROOM_POST_NOT_FOUND';
  END IF;
  BEGIN
    r := fn__assert_room_visible(p_viewer_id, v_room_id);
  EXCEPTION WHEN SQLSTATE 'JA404' THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ROOM_POST_NOT_FOUND';
  END;
  IF r.closed_at IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ROOM_POST_NOT_FOUND';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM room_members m WHERE m.room_id = v_room_id AND m.user_id = p_viewer_id
                   AND m.left_at IS NULL AND m.banned_at IS NULL) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA403', MESSAGE = 'NOT_A_MEMBER';
  END IF;
  RETURN v_room_id;
END $$;
-- @end-function

-- @function rooms/fn__assert_room_visible.sql
-- Returns a room the viewer may open (BR-UD-03, BR-UD-10): not deleted, host ACTIVE, no block
-- either way between viewer and host, and the viewer not banned from it. Listed or not (an
-- unlisted room opens by link). A closed room is returned too: its header shows the closed notice
-- and its posts are gone (BR-UD-09). Anything else is JA404 ROOM_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn__assert_room_visible(p_viewer_id uuid, p_room_id uuid)
RETURNS rooms
LANGUAGE plpgsql STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  r rooms%ROWTYPE;
BEGIN
  SELECT x.* INTO r
  FROM rooms x JOIN users h ON h.id = x.host_id
  WHERE x.id = p_room_id AND x.deleted_at IS NULL AND h.status = 'ACTIVE';

  IF NOT FOUND OR fn__is_blocked_either_way(p_viewer_id, r.host_id)
     OR EXISTS (SELECT 1 FROM room_members m
                WHERE m.room_id = p_room_id AND m.user_id = p_viewer_id AND m.banned_at IS NOT NULL) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ROOM_NOT_FOUND';
  END IF;
  RETURN r;
END $$;
-- @end-function

-- @function rooms/fn__attach_room_avatar.sql
-- Checks a room photo the way fn_update_profile checks an avatar (BR-UD-01): the viewer's own
-- media with purpose AVATAR that has not failed and is not someone's avatar or another room's
-- photo already (p_room_id: the room being edited, whose own photo is fine). A just-uploaded one is
-- marked UPLOADED; the API enqueues its processing (a no-op for READY media).
CREATE OR REPLACE FUNCTION fn__attach_room_avatar(p_viewer_id uuid, p_media_id uuid, p_room_id uuid)
RETURNS void
LANGUAGE plpgsql VOLATILE
SET search_path = public, pg_temp
AS $$
DECLARE
  m media_assets%ROWTYPE;
BEGIN
  SELECT * INTO m FROM media_assets a WHERE a.id = p_media_id FOR UPDATE;
  IF NOT FOUND OR m.owner_id <> p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'MEDIA_NOT_FOUND';
  END IF;
  IF m.purpose <> 'AVATAR' OR m.status IN ('FAILED', 'DELETED')
     OR EXISTS (SELECT 1 FROM users u WHERE u.avatar_media_id = p_media_id)
     OR EXISTS (SELECT 1 FROM rooms r WHERE r.avatar_media_id = p_media_id AND r.id IS DISTINCT FROM p_room_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'MEDIA_NOT_ATTACHABLE';
  END IF;
  UPDATE media_assets a SET status = 'UPLOADED', uploaded_at = now() WHERE a.id = p_media_id AND a.status = 'PENDING_UPLOAD';
END $$;
-- @end-function

-- @function rooms/fn__bump_reaction.sql
-- room_posts.reaction_counts with one reaction's count moved by p_delta (BR-UD-04); a count that
-- reaches zero leaves the object, so the app shows only the reactions someone chose.
CREATE OR REPLACE FUNCTION fn__bump_reaction(p_counts jsonb, p_reaction room_reaction, p_delta int)
RETURNS jsonb
LANGUAGE sql IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE WHEN COALESCE((p_counts->>p_reaction::text)::int, 0) + p_delta <= 0
              THEN p_counts - p_reaction::text
              ELSE jsonb_set(p_counts, ARRAY[p_reaction::text],
                             to_jsonb(COALESCE((p_counts->>p_reaction::text)::int, 0) + p_delta))
         END
$$;
-- @end-function

-- @function rooms/fn__publish_room_post.sql
-- Publishes a PROCESSING room post once every one of its media items is READY (none for text and
-- polls): the room's post count and latest post move, and the host's own read mark with it.
-- Returns true when it published the post now, so the caller queues the members' push once.
CREATE OR REPLACE FUNCTION fn__publish_room_post(p_room_post_id uuid)
RETURNS boolean
LANGUAGE plpgsql VOLATILE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_room_id   uuid;
  v_author_id uuid;
BEGIN
  UPDATE room_posts p SET status = 'PUBLISHED', published_at = now()
  WHERE p.id = p_room_post_id AND p.status = 'PROCESSING'
    AND NOT EXISTS (SELECT 1 FROM room_post_media rm JOIN media_assets a ON a.id = rm.media_id
                    WHERE rm.room_post_id = p_room_post_id AND a.status <> 'READY')
  RETURNING p.room_id, p.author_id INTO v_room_id, v_author_id;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  UPDATE rooms r SET post_count = r.post_count + 1, last_post_at = now(),
         last_post_id = CASE WHEN r.last_post_id IS NULL OR r.last_post_id < p_room_post_id
                             THEN p_room_post_id ELSE r.last_post_id END
  WHERE r.id = v_room_id;
  UPDATE room_members m SET read_up_to = p_room_post_id
  WHERE m.room_id = v_room_id AND m.user_id = v_author_id
    AND (m.read_up_to IS NULL OR m.read_up_to < p_room_post_id);
  RETURN true;
END $$;
-- @end-function

-- @function rooms/fn__room_poll.sql
-- A poll as the app shows it (BR-UD-05): options in order, the viewer's vote, and the results —
-- counts and the total only once the viewer has voted, or to the host, or always with
-- p_all_results (an admin). Null for any other kind.
CREATE OR REPLACE FUNCTION fn__room_poll(p_viewer_id uuid, p_room_post_id uuid, p_all_results boolean DEFAULT false)
RETURNS jsonb
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  WITH ctx AS (
    SELECT p.id, p.vote_count,
           (SELECT v.option_id FROM room_poll_votes v WHERE v.room_post_id = p.id AND v.user_id = p_viewer_id) AS mine,
           p_all_results OR p.author_id IS NOT DISTINCT FROM p_viewer_id AS is_author
    FROM room_posts p WHERE p.id = p_room_post_id AND p.kind = 'POLL'
  )
  SELECT jsonb_build_object(
           'myOptionId', c.mine,
           'voteCount', CASE WHEN c.mine IS NOT NULL OR c.is_author THEN c.vote_count END,
           'options', (SELECT jsonb_agg(jsonb_build_object(
                                'id', o.id, 'label', o.label,
                                'voteCount', CASE WHEN c.mine IS NOT NULL OR c.is_author THEN o.vote_count END)
                              ORDER BY o.position)
                       FROM room_poll_options o WHERE o.room_post_id = c.id))
  FROM ctx c
$$;
-- @end-function

-- @function rooms/fn__room_post_media.sql
-- A room post's media in order, the shape fn_get_home_feed uses: a photo carries feedKey; a video
-- videoKey, posterKey and durationMs; both thumbKey and the size of what is shown. Null when none.
CREATE OR REPLACE FUNCTION fn__room_post_media(p_room_post_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_agg(jsonb_build_object(
           'id', ma.id, 'kind', ma.kind, 'blurhash', ma.blurhash,
           'feedKey', fv.object_key, 'thumbKey', tv.object_key,
           'posterKey', pv.object_key, 'videoKey', vv.object_key, 'durationMs', ma.duration_ms,
           'width', COALESCE(fv.width, vv.width), 'height', COALESCE(fv.height, vv.height))
           ORDER BY rm.position)
  FROM room_post_media rm
  JOIN media_assets ma ON ma.id = rm.media_id
  LEFT JOIN media_variants fv ON fv.media_id = ma.id AND fv.variant = 'FEED'
  LEFT JOIN media_variants tv ON tv.media_id = ma.id AND tv.variant = 'THUMB'
  LEFT JOIN media_variants pv ON pv.media_id = ma.id AND pv.variant = 'POSTER'
  LEFT JOIN media_variants vv ON vv.media_id = ma.id AND vv.variant = 'VIDEO_720'
  WHERE rm.room_post_id = p_room_post_id
$$;
-- @end-function

-- @function rooms/fn__room_unread.sql
-- How many PUBLISHED posts of a room come after a member's read mark (BR-UD-06), counted up to
-- 100 so a long-unread room costs at most that many index rows; the app shows "99+".
CREATE OR REPLACE FUNCTION fn__room_unread(p_room_id uuid, p_read_up_to uuid)
RETURNS int
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  SELECT count(*)::int FROM (
    SELECT 1 FROM room_posts p
    WHERE p.room_id = p_room_id AND p.status = 'PUBLISHED'
      AND p.id > COALESCE(p_read_up_to, '00000000-0000-0000-0000-000000000000'::uuid)
    LIMIT 100) x
$$;
-- @end-function

-- @function rooms/fn_create_room_post.sql
-- POST /rooms/:id/posts (BR-UD-02, BR-UD-05). Only the host posts, in an open room:
--   TEXT   body (≤ 2000), no media
--   PHOTO  1–10 photos (uploads with purpose ROOM_POST), body optional
--   VIDEO  exactly one video (purpose ROOM_POST, ≤ 60 s like posts), body optional
--   POLL   body is the question (≤ 300), 2–4 distinct options of ≤ 80, no media
-- Text and polls publish at once (published = true: the API queues the members' push); photos
-- and videos are PROCESSING until their media is READY (fn_complete_media_processing), and the
-- worker queues the push then. JA400 ROOM_POST_INVALID for any other shape.
--
-- Idempotency-Key: a repeat with the same key and request hash returns the original post
-- (replayed = true, nothing to process or push); the same key with a different request is JA409.
CREATE OR REPLACE FUNCTION fn_create_room_post(
  p_viewer_id       uuid,
  p_room_id         uuid,
  p_kind            room_post_kind,
  p_body            text,
  p_media_ids       uuid[],
  p_poll_options    text[],
  p_idempotency_key text,
  p_request_hash    text)
RETURNS TABLE (room_post_id uuid, status post_status, media_to_process uuid[], published boolean, replayed boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c_route  constant text := 'POST /rooms/:id/posts';
  v_replay  jsonb;
  v_id      uuid;
  v_body    text := NULLIF(btrim(p_body), '');
  v_media   uuid[] := COALESCE(p_media_ids, '{}');
  v_options text[];
  v_media_r record;
  v_kind    media_kind := CASE WHEN p_kind = 'VIDEO' THEN 'VIDEO'::media_kind ELSE 'IMAGE'::media_kind END;
  v_pub     boolean := false;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_room_host(p_viewer_id, p_room_id, true);

  IF p_idempotency_key IS NOT NULL THEN
    v_replay := fn__claim_idempotency_key(p_viewer_id, p_idempotency_key, c_route, p_request_hash);
    IF v_replay IS NOT NULL THEN
      RETURN QUERY
      SELECT p.id, p.status, '{}'::uuid[], false, true FROM room_posts p WHERE p.id = (v_replay->>'roomPostId')::uuid;
      RETURN;
    END IF;
  END IF;

  SELECT array_agg(btrim(o) ORDER BY ord) INTO v_options
  FROM unnest(COALESCE(p_poll_options, '{}')) WITH ORDINALITY AS t(o, ord);
  v_options := COALESCE(v_options, '{}');

  IF length(v_body) > 2000
     OR (p_kind IN ('TEXT', 'POLL') AND (v_body IS NULL OR cardinality(v_media) > 0))
     OR (p_kind <> 'POLL' AND cardinality(v_options) > 0)
     OR (p_kind = 'PHOTO' AND cardinality(v_media) NOT BETWEEN 1 AND 10)
     OR (p_kind = 'VIDEO' AND cardinality(v_media) <> 1) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'ROOM_POST_INVALID';
  END IF;
  IF p_kind = 'POLL' AND (length(v_body) > 300 OR cardinality(v_options) NOT BETWEEN 2 AND 4
       OR EXISTS (SELECT 1 FROM unnest(v_options) o WHERE length(o) NOT BETWEEN 1 AND 80)
       OR (SELECT count(DISTINCT lower(o)) FROM unnest(v_options) o) <> cardinality(v_options)) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'POLL_OPTIONS_INVALID';
  END IF;

  IF cardinality(v_media) > 0 THEN
    IF (SELECT count(DISTINCT x) FROM unnest(v_media) x) <> cardinality(v_media) THEN
      RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'MEDIA_NOT_ATTACHABLE';
    END IF;
    FOR v_media_r IN
      SELECT m.id, m.owner_id, m.purpose, m.status, m.kind FROM media_assets m
      WHERE m.id = ANY (v_media) ORDER BY m.id FOR UPDATE
    LOOP
      IF v_media_r.owner_id <> p_viewer_id THEN
        RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'MEDIA_NOT_FOUND';
      END IF;
      IF v_media_r.purpose <> 'ROOM_POST' OR v_media_r.status <> 'PENDING_UPLOAD' OR v_media_r.kind <> v_kind
         OR EXISTS (SELECT 1 FROM room_post_media rm WHERE rm.media_id = v_media_r.id) THEN
        RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'MEDIA_NOT_ATTACHABLE';
      END IF;
    END LOOP;
    IF (SELECT count(*) FROM media_assets m WHERE m.id = ANY (v_media)) <> cardinality(v_media) THEN
      RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'MEDIA_NOT_FOUND';
    END IF;
  END IF;

  INSERT INTO room_posts (room_id, author_id, kind, body) VALUES (p_room_id, p_viewer_id, p_kind, v_body)
  RETURNING id INTO v_id;

  INSERT INTO room_post_media (room_post_id, media_id, position)
  SELECT v_id, t.media_id, (t.ord - 1)::smallint FROM unnest(v_media) WITH ORDINALITY AS t(media_id, ord);
  UPDATE media_assets m SET status = 'UPLOADED', uploaded_at = now() WHERE m.id = ANY (v_media);

  INSERT INTO room_poll_options (room_post_id, position, label)
  SELECT v_id, (t.ord - 1)::smallint, t.label FROM unnest(v_options) WITH ORDINALITY AS t(label, ord);

  IF cardinality(v_media) = 0 THEN
    v_pub := fn__publish_room_post(v_id);
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    UPDATE idempotency_keys k SET response_body = jsonb_build_object('roomPostId', v_id)
    WHERE k.user_id = p_viewer_id AND k.key = p_idempotency_key;
  END IF;

  RETURN QUERY SELECT p.id, p.status, v_media, v_pub, false FROM room_posts p WHERE p.id = v_id;
END $$;
-- @end-function

-- @function rooms/fn_create_room.sql
-- POST /rooms (BR-UD-01, D-18, Kidili K4.2). Anyone ACTIVE starts a room: a name (2–60, unique
-- among their rooms), what it is about (≤ 300), a topic, whether it shows in Rooms to join, and
-- optionally a photo (an AVATAR upload). The host is its first member. At most 20 rooms per host
-- (JA422 ROOM_LIMIT). avatar_to_process: the API enqueues it after commit.
CREATE OR REPLACE FUNCTION fn_create_room(
  p_viewer_id       uuid,
  p_name            text,
  p_about           text,
  p_topic           room_topic,
  p_is_listed       boolean,
  p_avatar_media_id uuid)
RETURNS TABLE (room_id uuid, avatar_to_process uuid[])
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c_max_rooms constant int := 20;
  v_name    text := btrim(p_name);
  v_about   text := NULLIF(btrim(p_about), '');
  v_room_id uuid;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  -- One host's rooms are created one at a time, so the limit holds.
  PERFORM 1 FROM users u WHERE u.id = p_viewer_id FOR UPDATE;

  IF v_name IS NULL OR length(v_name) NOT BETWEEN 2 AND 60 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'ROOM_NAME_INVALID';
  END IF;
  IF length(v_about) > 300 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'ROOM_ABOUT_TOO_LONG';
  END IF;
  IF (SELECT count(*) FROM rooms r WHERE r.host_id = p_viewer_id AND r.deleted_at IS NULL) >= c_max_rooms THEN
    RAISE EXCEPTION USING ERRCODE = 'JA422', MESSAGE = 'ROOM_LIMIT';
  END IF;
  IF p_avatar_media_id IS NOT NULL THEN
    PERFORM fn__attach_room_avatar(p_viewer_id, p_avatar_media_id, NULL);
  END IF;

  BEGIN
    INSERT INTO rooms (host_id, name, about, topic, is_listed, avatar_media_id, member_count)
    VALUES (p_viewer_id, v_name, v_about, p_topic, COALESCE(p_is_listed, true), p_avatar_media_id, 1)
    RETURNING id INTO v_room_id;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'ROOM_NAME_TAKEN';
  END;
  INSERT INTO room_members (room_id, user_id) VALUES (v_room_id, p_viewer_id);

  RETURN QUERY SELECT v_room_id,
    CASE WHEN p_avatar_media_id IS NULL THEN '{}'::uuid[] ELSE ARRAY[p_avatar_media_id] END;
END $$;
-- @end-function

-- @function rooms/fn_delete_room_post.sql
-- DELETE /rooms/posts/:id (BR-UD-02): the host deletes one of their room's posts, in any state
-- but DELETED; its media is queued for deletion and the room's post count follows. Someone
-- else's post is JA403 NOT_ROOM_HOST; an unknown or deleted one JA404 ROOM_POST_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn_delete_room_post(p_viewer_id uuid, p_room_post_id uuid)
RETURNS TABLE (room_post_id uuid, status post_status)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  p room_posts%ROWTYPE;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  SELECT * INTO p FROM room_posts x WHERE x.id = p_room_post_id AND x.status <> 'DELETED' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ROOM_POST_NOT_FOUND';
  END IF;
  PERFORM fn__assert_room_host(p_viewer_id, p.room_id, false);

  UPDATE room_posts x SET status = 'DELETED', deleted_at = now() WHERE x.id = p_room_post_id;
  IF p.status = 'PUBLISHED' THEN
    UPDATE rooms r SET post_count = r.post_count - 1 WHERE r.id = p.room_id;
  END IF;
  PERFORM fn__queue_media_deletion(ARRAY(SELECT rm.media_id FROM room_post_media rm WHERE rm.room_post_id = p_room_post_id));

  RETURN QUERY SELECT p_room_post_id, 'DELETED'::post_status;
END $$;
-- @end-function

-- @function rooms/fn_delete_room.sql
-- DELETE /rooms/:id (App Flow §16.6 step 5, Delete room). The host deletes the room: gone for
-- everyone at once, open or closed; its photo and every post's media are queued for deletion. The
-- rows stay (reports point at them); the account purge removes them with the host.
CREATE OR REPLACE FUNCTION fn_delete_room(p_viewer_id uuid, p_room_id uuid)
RETURNS TABLE (room_id uuid, deleted boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  r rooms%ROWTYPE;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  r := fn__assert_room_host(p_viewer_id, p_room_id, false);

  -- Posts the host already deleted had their media queued then.
  PERFORM fn__queue_media_deletion(ARRAY(
    SELECT rm.media_id FROM room_post_media rm JOIN room_posts p ON p.id = rm.room_post_id
    WHERE p.room_id = p_room_id AND p.status <> 'DELETED'
    UNION ALL
    SELECT r.avatar_media_id WHERE r.avatar_media_id IS NOT NULL));
  UPDATE rooms x SET deleted_at = now() WHERE x.id = p_room_id;
  UPDATE room_posts p SET status = 'DELETED', deleted_at = now()
  WHERE p.room_id = p_room_id AND p.status <> 'DELETED';

  RETURN QUERY SELECT p_room_id, true;
END $$;
-- @end-function

-- @function rooms/fn_get_my_rooms.sql
-- GET /rooms/mine (BR-UD-07, App Flow §16.6 step 1 "Your rooms"): the rooms the viewer hosts or
-- has joined, latest post first (a room without posts by when it was joined), each with its
-- latest post's preview and the unread count (BR-UD-06). Rooms the viewer may no longer open
-- (deleted, host not ACTIVE, a block) are left out; closed ones stay, marked, with no unread.
-- Cursor: the last row's (sort_at, room_id).
CREATE OR REPLACE FUNCTION fn_get_my_rooms(
  p_viewer_id   uuid,
  p_cursor_time timestamptz DEFAULT NULL,
  p_cursor_id   uuid        DEFAULT NULL,
  p_limit       int         DEFAULT 20)
RETURNS TABLE (
  room_id uuid, name citext, avatar_s_key text, is_verified boolean, member_count int,
  is_host boolean, muted boolean, closed boolean,
  last_post_kind room_post_kind, last_post_preview text, last_post_at timestamptz,
  unread_count int, sort_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c record := fn__cursor(p_cursor_time, p_cursor_id, p_limit);
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  RETURN QUERY
  SELECT r.id, r.name, av.object_key, r.is_verified, r.member_count,
         r.host_id = p_viewer_id, m.muted, r.closed_at IS NOT NULL,
         lp.kind, left(lp.body, 140), r.last_post_at,
         CASE WHEN r.closed_at IS NOT NULL THEN 0 ELSE fn__room_unread(r.id, m.read_up_to) END,
         COALESCE(r.last_post_at, m.joined_at) AS sort_at
  FROM room_members m
  JOIN rooms r ON r.id = m.room_id AND r.deleted_at IS NULL
  JOIN users h ON h.id = r.host_id AND h.status = 'ACTIVE'
  LEFT JOIN room_posts lp ON lp.id = r.last_post_id AND lp.status = 'PUBLISHED'
  LEFT JOIN media_variants av ON av.media_id = r.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE m.user_id = p_viewer_id AND m.left_at IS NULL AND m.banned_at IS NULL
    AND NOT fn__is_blocked_either_way(p_viewer_id, r.host_id)
    AND (COALESCE(r.last_post_at, m.joined_at), r.id) < (c.cursor_time, c.cursor_id)
  ORDER BY COALESCE(r.last_post_at, m.joined_at) DESC, r.id DESC
  LIMIT c.page_limit;
END $$;
-- @end-function

-- @function rooms/fn_get_room_members.sql
-- GET /rooms/:id/members?banned= (App Flow §16.6 step 5, Members): the host's list of the room's
-- members, newest first, or (p_banned) of the people they banned. Only the host (JA403
-- NOT_ROOM_HOST). Cursor: the last row's (since, user_id).
CREATE OR REPLACE FUNCTION fn_get_room_members(
  p_viewer_id   uuid,
  p_room_id     uuid,
  p_banned      boolean     DEFAULT false,
  p_cursor_time timestamptz DEFAULT NULL,
  p_cursor_id   uuid        DEFAULT NULL,
  p_limit       int         DEFAULT 20)
RETURNS TABLE (
  user_id uuid, username citext, display_name varchar, avatar_key text, is_verified boolean,
  is_host boolean, since timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c record := fn__cursor(p_cursor_time, p_cursor_id, p_limit);
  r rooms%ROWTYPE;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  r := fn__assert_room_host(p_viewer_id, p_room_id, false);

  RETURN QUERY
  SELECT u.id, u.username, u.display_name, av.object_key, u.is_verified, u.id = r.host_id,
         CASE WHEN COALESCE(p_banned, false) THEN m.banned_at ELSE m.joined_at END AS since
  FROM room_members m
  JOIN users u ON u.id = m.user_id AND u.status = 'ACTIVE'
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE m.room_id = p_room_id
    AND CASE WHEN COALESCE(p_banned, false) THEN m.banned_at IS NOT NULL
             ELSE m.left_at IS NULL AND m.banned_at IS NULL END
    AND (CASE WHEN COALESCE(p_banned, false) THEN m.banned_at ELSE m.joined_at END, u.id) < (c.cursor_time, c.cursor_id)
  ORDER BY since DESC, u.id DESC
  LIMIT c.page_limit;
END $$;
-- @end-function

-- @function rooms/fn_get_room_posts.sql
-- GET /rooms/:id/posts?cursor= (App Flow §16.6 step 2): a room's posts, newest first (the app
-- shows them newest at the bottom), to anyone who may open the room, member or not (BR-UD-03).
-- Each carries its reactions (the counts and the viewer's own), views, media and poll
-- (fn__room_poll: results once voted). The host also sees their own posts still PROCESSING, or
-- FAILED, and the ones an admin hid, with the reason (BR-UD-09). A closed room has none.
-- Cursor: the last row's room_post_id (UUIDv7, so it orders by time).
CREATE OR REPLACE FUNCTION fn_get_room_posts(
  p_viewer_id uuid,
  p_room_id   uuid,
  p_cursor_id uuid DEFAULT NULL,
  p_limit     int  DEFAULT 20)
RETURNS TABLE (
  room_post_id uuid, kind room_post_kind, body varchar, status post_status, created_at timestamptz,
  published_at timestamptz, reaction_count int, reaction_counts jsonb, my_reaction room_reaction,
  view_count int, media jsonb, poll jsonb, hidden_reason varchar)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  r       rooms%ROWTYPE;
  v_host  boolean;
  v_id    uuid := COALESCE(p_cursor_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid);
  v_limit int  := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50) + 1;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  r := fn__assert_room_visible(p_viewer_id, p_room_id);
  IF r.closed_at IS NOT NULL THEN
    RETURN;
  END IF;
  v_host := r.host_id = p_viewer_id;

  RETURN QUERY
  SELECT p.id, p.kind, p.body, p.status, p.created_at, p.published_at, p.reaction_count, p.reaction_counts,
         (SELECT x.reaction FROM room_reactions x WHERE x.room_post_id = p.id AND x.user_id = p_viewer_id),
         p.view_count, fn__room_post_media(p.id),
         CASE WHEN p.kind = 'POLL' THEN fn__room_poll(p_viewer_id, p.id) END,
         CASE WHEN v_host THEN p.hidden_reason END
  FROM room_posts p
  WHERE p.room_id = p_room_id AND p.id < v_id
    AND (p.status = 'PUBLISHED' OR (v_host AND p.status IN ('PROCESSING', 'FAILED', 'HIDDEN')))
  ORDER BY p.id DESC
  LIMIT v_limit;
END $$;
-- @end-function

-- @function rooms/fn_get_room.sql
-- GET /rooms/:id (App Flow §16.6 step 2): the room's header and the viewer's place in it — host,
-- member (with mute and unread), or neither (Join room). A closed room comes back with closed =
-- true and no unread; only its host gets the reason (BR-UD-09). JA404 as fn__assert_room_visible.
CREATE OR REPLACE FUNCTION fn_get_room(p_viewer_id uuid, p_room_id uuid)
RETURNS TABLE (
  room_id uuid, name citext, about varchar, topic room_topic, avatar_s_key text, avatar_m_key text,
  is_listed boolean, is_verified boolean, member_count int, post_count int, created_at timestamptz,
  closed boolean, closed_reason varchar,
  host_id uuid, host_username citext, host_display_name varchar, host_avatar_key text, host_is_verified boolean,
  is_host boolean, is_member boolean, muted boolean, unread_count int)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  r rooms%ROWTYPE;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  r := fn__assert_room_visible(p_viewer_id, p_room_id);

  RETURN QUERY
  SELECT r.id, r.name, r.about, r.topic, avs.object_key, avm.object_key,
         r.is_listed, r.is_verified, r.member_count, r.post_count, r.created_at,
         r.closed_at IS NOT NULL, CASE WHEN r.host_id = p_viewer_id THEN r.closed_reason END,
         h.id, h.username, h.display_name, hav.object_key, h.is_verified,
         r.host_id = p_viewer_id, m.user_id IS NOT NULL, COALESCE(m.muted, false),
         CASE WHEN m.user_id IS NULL OR r.closed_at IS NOT NULL THEN 0
              ELSE fn__room_unread(r.id, m.read_up_to) END
  FROM users h
  LEFT JOIN media_variants avs ON avs.media_id = r.avatar_media_id AND avs.variant = 'AVATAR_S'
  LEFT JOIN media_variants avm ON avm.media_id = r.avatar_media_id AND avm.variant = 'AVATAR_M'
  LEFT JOIN media_variants hav ON hav.media_id = h.avatar_media_id AND hav.variant = 'AVATAR_S'
  LEFT JOIN room_members m ON m.room_id = r.id AND m.user_id = p_viewer_id
                          AND m.left_at IS NULL AND m.banned_at IS NULL
  WHERE h.id = r.host_id;
END $$;
-- @end-function

-- @function rooms/fn_get_rooms_to_join.sql
-- GET /rooms/discover?topic=&q= (BR-UD-03, BR-UD-07, App Flow §16.6 step 1 "Rooms to join"):
-- listed, open rooms the viewer has not joined, most members first, optionally of one topic and
-- with a name containing p_query. Never a room the viewer may not open (fn__assert_room_visible's
-- rule). Cursor: the last row's (member_count, room_id).
CREATE OR REPLACE FUNCTION fn_get_rooms_to_join(
  p_viewer_id    uuid,
  p_topic        room_topic DEFAULT NULL,
  p_query        text       DEFAULT NULL,
  p_cursor_count int        DEFAULT NULL,
  p_cursor_id    uuid       DEFAULT NULL,
  p_limit        int        DEFAULT 20)
RETURNS TABLE (
  room_id uuid, name citext, about varchar, topic room_topic, avatar_s_key text, is_verified boolean,
  member_count int, last_post_at timestamptz,
  host_id uuid, host_username citext, host_display_name varchar)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_count int  := COALESCE(p_cursor_count, 2147483647);
  v_id    uuid := COALESCE(p_cursor_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid);
  v_limit int  := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50) + 1;
  v_query text := NULLIF(btrim(p_query), '');
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  RETURN QUERY
  SELECT r.id, r.name, r.about, r.topic, av.object_key, r.is_verified, r.member_count, r.last_post_at,
         h.id, h.username, h.display_name
  FROM rooms r
  JOIN users h ON h.id = r.host_id AND h.status = 'ACTIVE'
  LEFT JOIN media_variants av ON av.media_id = r.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE r.is_listed AND r.closed_at IS NULL AND r.deleted_at IS NULL
    AND (p_topic IS NULL OR r.topic = p_topic)
    AND (v_query IS NULL OR strpos(lower(r.name::text), lower(v_query)) > 0)
    AND (r.member_count, r.id) < (v_count, v_id)
    AND NOT EXISTS (SELECT 1 FROM room_members m WHERE m.room_id = r.id AND m.user_id = p_viewer_id
                      AND ((m.left_at IS NULL) OR m.banned_at IS NOT NULL))
    AND NOT fn__is_blocked_either_way(p_viewer_id, r.host_id)
  ORDER BY r.member_count DESC, r.id DESC
  LIMIT v_limit;
END $$;
-- @end-function

-- @function rooms/fn_get_udaku_counts.sql
-- GET /rooms/counts (BR-UD-06): for the dot on the Udaku tab, how many of the viewer's open,
-- unmuted rooms have posts they have not seen. Same visibility as fn_get_my_rooms.
CREATE OR REPLACE FUNCTION fn_get_udaku_counts(p_viewer_id uuid)
RETURNS TABLE (unread_rooms int)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  RETURN QUERY
  SELECT count(*)::int
  FROM room_members m
  JOIN rooms r ON r.id = m.room_id AND r.deleted_at IS NULL AND r.closed_at IS NULL
  JOIN users h ON h.id = r.host_id AND h.status = 'ACTIVE'
  WHERE m.user_id = p_viewer_id AND m.left_at IS NULL AND m.banned_at IS NULL AND NOT m.muted
    AND EXISTS (SELECT 1 FROM room_posts p
                WHERE p.room_id = r.id AND p.status = 'PUBLISHED'
                  AND p.id > COALESCE(m.read_up_to, '00000000-0000-0000-0000-000000000000'::uuid))
    AND NOT fn__is_blocked_either_way(p_viewer_id, r.host_id);
END $$;
-- @end-function

-- @function rooms/fn_join_room.sql
-- POST /rooms/:id/join (BR-UD-03). Anyone who may open the room joins it, listed or not; not a
-- closed room (JA409 ROOM_CLOSED). A first join starts reading from the room's latest post, so
-- unread begins at 0; a rejoin keeps the earlier read mark. Idempotent; member_count follows.
CREATE OR REPLACE FUNCTION fn_join_room(p_viewer_id uuid, p_room_id uuid)
RETURNS TABLE (joined boolean, member_count int)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  r       rooms%ROWTYPE;
  v_rows  int;
  v_count int;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  r := fn__assert_room_visible(p_viewer_id, p_room_id);
  IF r.closed_at IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'ROOM_CLOSED';
  END IF;

  INSERT INTO room_members AS m (room_id, user_id, read_up_to) VALUES (p_room_id, p_viewer_id, r.last_post_id)
  ON CONFLICT (room_id, user_id) DO UPDATE SET left_at = NULL, joined_at = now(), muted = false
    WHERE m.left_at IS NOT NULL AND m.banned_at IS NULL;
  GET DIAGNOSTICS v_rows = ROW_COUNT;

  UPDATE rooms x SET member_count = x.member_count + v_rows WHERE x.id = p_room_id
  RETURNING x.member_count INTO v_count;
  RETURN QUERY SELECT true, v_count;
END $$;
-- @end-function

-- @function rooms/fn_leave_room.sql
-- DELETE /rooms/:id/join (BR-UD-03): a member leaves, at any time, open room or closed. The host
-- cannot leave their own room (JA422 HOST_CANNOT_LEAVE; they delete it instead). Idempotent;
-- member_count follows. The row stays with left_at, keeping the read mark for a rejoin.
CREATE OR REPLACE FUNCTION fn_leave_room(p_viewer_id uuid, p_room_id uuid)
RETURNS TABLE (joined boolean, member_count int)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  r       rooms%ROWTYPE;
  v_rows  int;
  v_count int;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  r := fn__assert_room_visible(p_viewer_id, p_room_id);
  IF r.host_id = p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA422', MESSAGE = 'HOST_CANNOT_LEAVE';
  END IF;

  UPDATE room_members m SET left_at = now()
  WHERE m.room_id = p_room_id AND m.user_id = p_viewer_id AND m.left_at IS NULL;
  GET DIAGNOSTICS v_rows = ROW_COUNT;

  UPDATE rooms x SET member_count = x.member_count - v_rows WHERE x.id = p_room_id
  RETURNING x.member_count INTO v_count;
  RETURN QUERY SELECT false, v_count;
END $$;
-- @end-function

-- @function rooms/fn_mark_room_read.sql
-- POST /rooms/:id/read (BR-UD-06, BR-UD-08): a member has seen the room up to p_up_to (null =
-- its latest post). The read mark only moves forward and never past the latest published post;
-- every post it passes gains one view, so each member counts once per post (the host's own
-- posts are already behind their mark). Not a member, or a closed room: nothing changes.
CREATE OR REPLACE FUNCTION fn_mark_room_read(p_viewer_id uuid, p_room_id uuid, p_up_to uuid)
RETURNS TABLE (read_up_to uuid, unread_count int)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  r       rooms%ROWTYPE;
  v_old   uuid;
  v_new   uuid;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  r := fn__assert_room_visible(p_viewer_id, p_room_id);

  SELECT m.read_up_to INTO v_old FROM room_members m
  WHERE m.room_id = p_room_id AND m.user_id = p_viewer_id AND m.left_at IS NULL
  FOR UPDATE;
  IF NOT FOUND OR r.closed_at IS NOT NULL OR r.last_post_id IS NULL THEN
    RETURN QUERY SELECT v_old, 0; RETURN;
  END IF;

  v_new := CASE WHEN p_up_to IS NULL OR p_up_to > r.last_post_id THEN r.last_post_id ELSE p_up_to END;
  IF v_old IS NOT NULL AND v_new <= v_old THEN
    RETURN QUERY SELECT v_old, fn__room_unread(p_room_id, v_old); RETURN;
  END IF;

  UPDATE room_posts p SET view_count = p.view_count + 1
  WHERE p.room_id = p_room_id AND p.status = 'PUBLISHED' AND p.author_id <> p_viewer_id
    AND p.id > COALESCE(v_old, '00000000-0000-0000-0000-000000000000'::uuid) AND p.id <= v_new;
  UPDATE room_members m SET read_up_to = v_new WHERE m.room_id = p_room_id AND m.user_id = p_viewer_id;

  RETURN QUERY SELECT v_new, fn__room_unread(p_room_id, v_new);
END $$;
-- @end-function

-- @function rooms/fn_set_room_member.sql
-- POST /rooms/:id/members/:userId/remove · /ban · /unban (BR-UD-10): the host removes a member
-- (they may rejoin), bans one (removed, and the room is gone for them, fn__assert_room_visible),
-- or lifts a ban (they may join again). The host is not a target (JA422 CANNOT_REMOVE_HOST);
-- someone who never joined is JA404 MEMBER_NOT_FOUND. Idempotent; member_count follows.
CREATE OR REPLACE FUNCTION fn_set_room_member(p_viewer_id uuid, p_room_id uuid, p_user_id uuid, p_action text)
RETURNS TABLE (user_id uuid, is_member boolean, banned boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  m room_members%ROWTYPE;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_room_host(p_viewer_id, p_room_id, false);
  IF p_action NOT IN ('REMOVE', 'BAN', 'UNBAN') THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'INVALID_ACTION';
  END IF;
  IF p_user_id = p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA422', MESSAGE = 'CANNOT_REMOVE_HOST';
  END IF;

  SELECT * INTO m FROM room_members x WHERE x.room_id = p_room_id AND x.user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'MEMBER_NOT_FOUND';
  END IF;

  IF p_action IN ('REMOVE', 'BAN') AND m.left_at IS NULL THEN
    UPDATE rooms r SET member_count = r.member_count - 1 WHERE r.id = p_room_id;
  END IF;
  UPDATE room_members x SET
    left_at   = CASE WHEN p_action = 'UNBAN' THEN x.left_at ELSE COALESCE(x.left_at, now()) END,
    banned_at = CASE p_action WHEN 'BAN' THEN COALESCE(x.banned_at, now()) WHEN 'UNBAN' THEN NULL ELSE x.banned_at END
  WHERE x.room_id = p_room_id AND x.user_id = p_user_id;

  RETURN QUERY SELECT x.user_id, x.left_at IS NULL, x.banned_at IS NOT NULL
  FROM room_members x WHERE x.room_id = p_room_id AND x.user_id = p_user_id;
END $$;
-- @end-function

-- @function rooms/fn_set_room_muted.sql
-- PUT / DELETE /rooms/:id/mute (BR-UD-06): a member turns the room's pushes off or on; the unread
-- count still shows. Not a member: JA403 NOT_A_MEMBER. Idempotent.
CREATE OR REPLACE FUNCTION fn_set_room_muted(p_viewer_id uuid, p_room_id uuid, p_muted boolean)
RETURNS TABLE (muted boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_room_visible(p_viewer_id, p_room_id);

  UPDATE room_members m SET muted = p_muted
  WHERE m.room_id = p_room_id AND m.user_id = p_viewer_id AND m.left_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA403', MESSAGE = 'NOT_A_MEMBER';
  END IF;
  RETURN QUERY SELECT p_muted;
END $$;
-- @end-function

-- @function rooms/fn_set_room_reaction.sql
-- PUT / DELETE /rooms/posts/:id/reaction (BR-UD-04, Q-K7): a member reacts with one of the six
-- reactions, changes it, or (p_reaction null) removes it — one per member per post. The post row
-- is locked first, so concurrent changes to its counts queue up rather than race. Not a member:
-- JA403 NOT_A_MEMBER (fn__assert_room_member).
CREATE OR REPLACE FUNCTION fn_set_room_reaction(p_viewer_id uuid, p_room_post_id uuid, p_reaction room_reaction)
RETURNS TABLE (my_reaction room_reaction, reaction_count int, reaction_counts jsonb)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_old room_reaction;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_room_member(p_viewer_id, p_room_post_id);
  PERFORM 1 FROM room_posts p WHERE p.id = p_room_post_id FOR UPDATE;

  SELECT x.reaction INTO v_old FROM room_reactions x WHERE x.room_post_id = p_room_post_id AND x.user_id = p_viewer_id;

  IF v_old IS NOT DISTINCT FROM p_reaction THEN
    NULL;
  ELSIF p_reaction IS NULL THEN
    DELETE FROM room_reactions x WHERE x.room_post_id = p_room_post_id AND x.user_id = p_viewer_id;
    UPDATE room_posts p SET reaction_count = p.reaction_count - 1,
           reaction_counts = fn__bump_reaction(p.reaction_counts, v_old, -1)
    WHERE p.id = p_room_post_id;
  ELSIF v_old IS NULL THEN
    INSERT INTO room_reactions (room_post_id, user_id, reaction) VALUES (p_room_post_id, p_viewer_id, p_reaction);
    UPDATE room_posts p SET reaction_count = p.reaction_count + 1,
           reaction_counts = fn__bump_reaction(p.reaction_counts, p_reaction, 1)
    WHERE p.id = p_room_post_id;
  ELSE
    UPDATE room_reactions x SET reaction = p_reaction, created_at = now()
    WHERE x.room_post_id = p_room_post_id AND x.user_id = p_viewer_id;
    UPDATE room_posts p
    SET reaction_counts = fn__bump_reaction(fn__bump_reaction(p.reaction_counts, v_old, -1), p_reaction, 1)
    WHERE p.id = p_room_post_id;
  END IF;

  RETURN QUERY SELECT p_reaction, p.reaction_count, p.reaction_counts FROM room_posts p WHERE p.id = p_room_post_id;
END $$;
-- @end-function

-- @function rooms/fn_update_room.sql
-- PATCH /rooms/:id (App Flow §16.6 step 5, Edit room). The host changes only the keys present in
-- p_patch: name, about (null or '' clears), topic, isListed, avatarMediaId (null clears). A
-- replaced photo is deleted from storage. Not on a closed room (JA409 ROOM_CLOSED).
CREATE OR REPLACE FUNCTION fn_update_room(p_viewer_id uuid, p_room_id uuid, p_patch jsonb)
RETURNS TABLE (room_id uuid, avatar_to_process uuid[])
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  r            rooms%ROWTYPE;
  v_name       text;
  v_about      text;
  v_new_avatar uuid;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  r := fn__assert_room_host(p_viewer_id, p_room_id, true);
  PERFORM 1 FROM rooms x WHERE x.id = p_room_id FOR UPDATE;

  v_name  := CASE WHEN p_patch ? 'name' THEN btrim(p_patch->>'name') ELSE r.name::text END;
  v_about := CASE WHEN p_patch ? 'about' THEN NULLIF(btrim(p_patch->>'about'), '') ELSE r.about END;
  IF v_name IS NULL OR length(v_name) NOT BETWEEN 2 AND 60 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'ROOM_NAME_INVALID';
  END IF;
  IF length(v_about) > 300 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'ROOM_ABOUT_TOO_LONG';
  END IF;

  v_new_avatar := r.avatar_media_id;
  IF p_patch ? 'avatarMediaId' THEN
    v_new_avatar := (p_patch->>'avatarMediaId')::uuid;
    IF v_new_avatar IS NOT NULL AND v_new_avatar IS DISTINCT FROM r.avatar_media_id THEN
      PERFORM fn__attach_room_avatar(p_viewer_id, v_new_avatar, p_room_id);
    END IF;
  END IF;

  BEGIN
    UPDATE rooms x SET
      name            = v_name,
      about           = v_about,
      topic           = CASE WHEN p_patch ? 'topic' THEN (p_patch->>'topic')::room_topic ELSE x.topic END,
      is_listed       = CASE WHEN p_patch ? 'isListed' THEN (p_patch->>'isListed')::boolean ELSE x.is_listed END,
      avatar_media_id = v_new_avatar
    WHERE x.id = p_room_id;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'ROOM_NAME_TAKEN';
  END;

  IF r.avatar_media_id IS NOT NULL AND r.avatar_media_id IS DISTINCT FROM v_new_avatar THEN
    PERFORM fn__queue_media_deletion(ARRAY[r.avatar_media_id]);
  END IF;

  RETURN QUERY SELECT p_room_id,
    CASE WHEN v_new_avatar IS NOT NULL AND v_new_avatar IS DISTINCT FROM r.avatar_media_id
         THEN ARRAY[v_new_avatar] ELSE '{}'::uuid[] END;
END $$;
-- @end-function

-- @function rooms/fn_vote_room_poll.sql
-- POST /rooms/posts/:id/vote (BR-UD-05): a member votes once in a poll, for one of its options,
-- and gets the results back (fn__room_poll). A second vote is JA409 ALREADY_VOTED; an option of
-- another poll, or a post that is not a poll, JA400 POLL_OPTION_INVALID.
CREATE OR REPLACE FUNCTION fn_vote_room_poll(p_viewer_id uuid, p_room_post_id uuid, p_option_id uuid)
RETURNS TABLE (poll jsonb)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_rows int;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_room_member(p_viewer_id, p_room_post_id);

  IF NOT EXISTS (SELECT 1 FROM room_poll_options o JOIN room_posts p ON p.id = o.room_post_id AND p.kind = 'POLL'
                 WHERE o.id = p_option_id AND o.room_post_id = p_room_post_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'POLL_OPTION_INVALID';
  END IF;

  INSERT INTO room_poll_votes (room_post_id, user_id, option_id) VALUES (p_room_post_id, p_viewer_id, p_option_id)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'ALREADY_VOTED';
  END IF;

  UPDATE room_posts p SET vote_count = p.vote_count + 1 WHERE p.id = p_room_post_id;
  UPDATE room_poll_options o SET vote_count = o.vote_count + 1 WHERE o.id = p_option_id;

  RETURN QUERY SELECT fn__room_poll(p_viewer_id, p_room_post_id);
END $$;
-- @end-function

-- @function safety/fn_submit_report.sql
-- POST /reports (BR-SF-02). The target must be something the viewer can see: an ACTIVE user who
-- has not blocked them, or a visible post / comment / live story (JA404 otherwise; BR-ST-08), or
-- a message the other person sent the reporter in their chat (BR-CH-08), or a room they may open
-- or a published post in one (BR-UD-09; the host is the reported user). Reporting yourself or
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
                       target_room_id, target_room_post_id, reported_user_id, reason, details)
  VALUES (p_viewer_id, p_target_type,
          CASE WHEN p_target_type = 'POST' THEN p_target_id END,
          CASE WHEN p_target_type = 'COMMENT' THEN p_target_id END,
          CASE WHEN p_target_type = 'STORY' THEN p_target_id END,
          CASE WHEN p_target_type = 'MESSAGE' THEN p_target_id END,
          CASE WHEN p_target_type = 'ROOM' THEN p_target_id END,
          CASE WHEN p_target_type = 'ROOM_POST' THEN p_target_id END,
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
                 r.target_room_post_id, r.reported_user_id) = p_target_id
    AND r.status IN ('OPEN', 'REVIEWING');
END $$;
-- @end-function

-- @function users/fn_get_profile.sql
-- GET /users/:username (BR-PR-01, story E1-06). Never returns email, date of birth or hashes.
-- JA404 when the user is unknown, not ACTIVE or has blocked the viewer. When the viewer blocked
-- the user, the header is returned with is_blocked_by_me = true (to offer Unblock) and the grid
-- and lists stay empty.
-- A private account (BR-PR-08) returns its header to everyone; can_see_content says whether the
-- viewer also gets its grid and lists, follow_requested whether the viewer has asked, and
-- follow_request_count (own profile only, else 0) how many people are waiting. is_verified: the
-- mark an admin gives (BR-UD-11, Kidili K4.2).
CREATE OR REPLACE FUNCTION fn_get_profile(p_viewer_id uuid, p_username text)
RETURNS TABLE (
  user_id uuid, username citext, display_name varchar, bio varchar,
  avatar_s_key text, avatar_m_key text,
  post_count int, follower_count int, following_count int,
  is_me boolean, is_following boolean, follows_me boolean, is_blocked_by_me boolean,
  created_at timestamptz,
  is_private boolean, can_see_content boolean, follow_requested boolean, follow_request_count int,
  is_verified boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  t record;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  t := fn__resolve_profile(p_viewer_id, p_username);

  RETURN QUERY
  SELECT u.id, u.username, u.display_name, u.bio, avs.object_key, avm.object_key,
         u.post_count, u.follower_count, u.following_count,
         u.id = p_viewer_id,
         EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = p_viewer_id AND f.following_id = u.id),
         EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = u.id AND f.following_id = p_viewer_id),
         t.blocked_by_me,
         u.created_at,
         u.is_private,
         fn__can_see_content(p_viewer_id, u.id) AND NOT t.blocked_by_me,
         EXISTS (SELECT 1 FROM follow_requests r WHERE r.requester_id = p_viewer_id AND r.target_id = u.id),
         CASE WHEN u.id = p_viewer_id THEN
           (SELECT count(*)::int FROM follow_requests r
            JOIN users q ON q.id = r.requester_id AND q.status = 'ACTIVE'
            WHERE r.target_id = u.id AND NOT fn__is_blocked_either_way(u.id, q.id))
         ELSE 0 END,
         u.is_verified
  FROM users u
  LEFT JOIN media_variants avs ON avs.media_id = u.avatar_media_id AND avs.variant = 'AVATAR_S'
  LEFT JOIN media_variants avm ON avm.media_id = u.avatar_media_id AND avm.variant = 'AVATAR_M'
  WHERE u.id = t.target_id;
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
