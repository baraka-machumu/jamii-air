-- Increment K, stage K3.2 2026-11-03 (BRS §6.3, BR-ST-01…08, Schema §24): 24-hour stories — one
-- photo or one video, seen by the same people as the author's posts, gone after a day.

-- AlterTable
ALTER TABLE "moderation_actions" ADD COLUMN     "target_story_id" UUID;

-- AlterTable
ALTER TABLE "reports" ADD COLUMN     "target_story_id" UUID;

-- CreateTable
CREATE TABLE "stories" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "author_id" UUID NOT NULL,
    "media_id" UUID NOT NULL,
    "text" VARCHAR(200),
    "status" "post_status" NOT NULL DEFAULT 'PROCESSING',
    "view_count" INTEGER NOT NULL DEFAULT 0,
    "like_count" INTEGER NOT NULL DEFAULT 0,
    "published_at" TIMESTAMPTZ,
    "expires_at" TIMESTAMPTZ,
    "hidden_at" TIMESTAMPTZ,
    "deleted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "story_views" (
    "story_id" UUID NOT NULL,
    "viewer_id" UUID NOT NULL,
    "viewed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "liked_at" TIMESTAMPTZ,

    CONSTRAINT "story_views_pkey" PRIMARY KEY ("story_id","viewer_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "stories_media_id_key" ON "stories"("media_id");

-- CreateIndex
CREATE INDEX "stories_author_id_created_at_idx" ON "stories"("author_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "story_views_story_id_viewed_at_idx" ON "story_views"("story_id", "viewed_at" DESC);

-- CreateIndex
CREATE INDEX "story_views_viewer_id_idx" ON "story_views"("viewer_id");

-- CreateIndex
CREATE INDEX "reports_target_story_id_idx" ON "reports"("target_story_id");

-- AddForeignKey
ALTER TABLE "stories" ADD CONSTRAINT "stories_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stories" ADD CONSTRAINT "stories_media_id_fkey" FOREIGN KEY ("media_id") REFERENCES "media_assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "story_views" ADD CONSTRAINT "story_views_story_id_fkey" FOREIGN KEY ("story_id") REFERENCES "stories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "story_views" ADD CONSTRAINT "story_views_viewer_id_fkey" FOREIGN KEY ("viewer_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_target_story_id_fkey" FOREIGN KEY ("target_story_id") REFERENCES "stories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_target_story_id_fkey" FOREIGN KEY ("target_story_id") REFERENCES "stories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ───────────── Constraints, indexes, grants (Schema §5, §9; raw SQL) ─────────────

ALTER TABLE stories ADD CONSTRAINT stories_text_len CHECK (text IS NULL OR length(btrim(text)) BETWEEN 1 AND 200);
ALTER TABLE stories ADD CONSTRAINT stories_counts_nonneg CHECK (view_count >= 0 AND like_count >= 0);
-- A published story always knows when it ends (published_at + 24 h, fn_complete_media_processing).
ALTER TABLE stories ADD CONSTRAINT stories_published_expires CHECK (
  status::text NOT IN ('PUBLISHED', 'HIDDEN') OR (published_at IS NOT NULL AND expires_at IS NOT NULL));

-- The tray and a person's stories: what is live, per author.
CREATE INDEX stories_live_idx ON stories (author_id, expires_at) WHERE status = 'PUBLISHED';
-- fn_maint_expire_stories: what has ended.
CREATE INDEX stories_expiry_idx ON stories (expires_at) WHERE status IN ('PUBLISHED', 'HIDDEN');

-- A video is a post or a story (BR-ST-01), never an avatar.
ALTER TABLE media_assets DROP CONSTRAINT media_assets_video_is_post;
ALTER TABLE media_assets ADD CONSTRAINT media_assets_video_is_post CHECK (
  kind::text <> 'VIDEO' OR purpose::text IN ('POST', 'STORY'));

-- A report names exactly one kind of target (BR-ST-08 adds stories).
ALTER TABLE reports DROP CONSTRAINT reports_target;
ALTER TABLE reports ADD CONSTRAINT reports_target CHECK (
  (target_type = 'USER'    AND target_post_id IS NULL AND target_comment_id IS NULL AND target_story_id IS NULL) OR
  (target_type = 'POST'    AND target_comment_id IS NULL AND target_story_id IS NULL) OR
  (target_type = 'COMMENT' AND target_post_id IS NULL AND target_story_id IS NULL) OR
  (target_type = 'STORY'   AND target_post_id IS NULL AND target_comment_id IS NULL));

DROP INDEX reports_open_dedupe;
CREATE UNIQUE INDEX reports_open_dedupe
  ON reports (reporter_id, target_type, COALESCE(target_post_id, target_comment_id, target_story_id, reported_user_id))
  WHERE status IN ('OPEN', 'REVIEWING');

-- stories and story_views have no grant at all: only procedures read or write them.

-- fn_admin_list_reports gains target_story_id: a new column in RETURNS TABLE needs the old
-- version dropped first (the grants block below puts EXECUTE back).
DROP FUNCTION fn_admin_list_reports(uuid, report_status[], report_target_type, timestamptz, uuid, int);

-- @function _common/fn__assert_story_visible.sql
-- Returns the author of a story the viewer may see: PUBLISHED and not yet expired, author ACTIVE,
-- no block either way, and the author public or followed (BR-ST-03, the posts rule). Anything
-- else raises JA404 STORY_NOT_FOUND, so an expired story looks like a deleted one (App Flow §16.3).
CREATE OR REPLACE FUNCTION fn__assert_story_visible(p_viewer_id uuid, p_story_id uuid)
RETURNS uuid
LANGUAGE plpgsql STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_author_id uuid;
BEGIN
  SELECT s.author_id INTO v_author_id
  FROM stories s JOIN users u ON u.id = s.author_id
  WHERE s.id = p_story_id AND s.status = 'PUBLISHED' AND s.expires_at > now() AND u.status = 'ACTIVE';

  IF NOT FOUND OR fn__is_blocked_either_way(p_viewer_id, v_author_id)
     OR NOT fn__can_see_content(p_viewer_id, v_author_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'STORY_NOT_FOUND';
  END IF;
  RETURN v_author_id;
END $$;
-- @end-function

-- @function admin/fn_admin_get_report.sql
-- GET /admin/reports/:id (App Flow §15.4): the report, a preview of the target (including hidden
-- or deleted content), other reports on the same target and the reported user's moderation
-- history. Opening an OPEN report moves it to REVIEWING. A story's preview carries its media, kept
-- while the report is open even after the story has ended (fn_maint_expire_stories; BR-ST-08).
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
           ELSE jsonb_build_object('userId', ru.id, 'bio', ru.bio, 'postCount', ru.post_count)
         END,
         COALESCE((
           SELECT jsonb_agg(jsonb_build_object('reportId', o.id, 'status', o.status, 'reason', o.reason,
                    'reporterUsername', ou.username, 'createdAt', o.created_at) ORDER BY o.created_at DESC)
           FROM reports o JOIN users ou ON ou.id = o.reporter_id
           WHERE o.id <> r.id AND o.target_type = r.target_type
             AND COALESCE(o.target_post_id, o.target_comment_id, o.target_story_id, o.reported_user_id)
               = COALESCE(r.target_post_id, r.target_comment_id, r.target_story_id, r.reported_user_id)), '[]'::jsonb),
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

-- @function admin/fn_admin_list_reports.sql
-- GET /admin/reports?status=&type=&cursor= (BR-SF-03, moderation queue). Oldest first, so the
-- longest-waiting reports are handled first; cursor = the last row's (created_at, report_id).
-- p_statuses NULL = OPEN and REVIEWING. Admins see reporters and hidden content (AP-08). A story's
-- preview is its text and its thumbnail (BR-ST-08, Kidili K3.5).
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
  target_post_id uuid, target_comment_id uuid, target_story_id uuid, target_preview text, target_thumb_key text,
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
         r.target_post_id, r.target_comment_id, r.target_story_id,
         (CASE r.target_type WHEN 'POST' THEN left(p.caption, 140)
                             WHEN 'COMMENT' THEN left(k.body, 140)
                             WHEN 'STORY' THEN st.text
                             ELSE ru.display_name END)::text,
         COALESCE(tv.object_key, sv.object_key),
         (SELECT count(*)::int FROM reports o
          WHERE o.status IN ('OPEN', 'REVIEWING') AND o.target_type = r.target_type
            AND COALESCE(o.target_post_id, o.target_comment_id, o.target_story_id, o.reported_user_id)
              = COALESCE(r.target_post_id, r.target_comment_id, r.target_story_id, r.reported_user_id))
  FROM reports r
  JOIN users rep ON rep.id = r.reporter_id
  JOIN users ru ON ru.id = r.reported_user_id
  LEFT JOIN posts p ON p.id = r.target_post_id
  LEFT JOIN comments k ON k.id = r.target_comment_id
  LEFT JOIN post_media pm ON pm.post_id = COALESCE(r.target_post_id, k.post_id) AND pm.position = 0
  LEFT JOIN media_variants tv ON tv.media_id = pm.media_id AND tv.variant = 'THUMB'
  LEFT JOIN stories st ON st.id = r.target_story_id
  LEFT JOIN media_variants sv ON sv.media_id = st.media_id AND sv.variant = 'THUMB'
  WHERE r.status = ANY (v_statuses)
    AND (p_target_type IS NULL OR r.target_type = p_target_type)
    AND (r.created_at, r.id) > (v_time, v_id)
  ORDER BY r.created_at, r.id
  LIMIT v_limit;
END $$;
-- @end-function

-- @function admin/fn_admin_remove_story.sql
-- POST /admin/stories/:id/remove (BR-ST-08, Kidili K3.5): an admin removes a story; it is HIDDEN,
-- gone for every app user at once. Its media stays until the story would have ended, then
-- fn_maint_expire_stories deletes it like any other. Logged in moderation_actions; closes
-- p_report_id if given. A story already removed or deleted is JA409 INVALID_STATE.
CREATE OR REPLACE FUNCTION fn_admin_remove_story(
  p_admin_id uuid, p_story_id uuid, p_note text, p_report_id uuid DEFAULT NULL)
RETURNS TABLE (story_id uuid, status post_status)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  s stories%ROWTYPE;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  PERFORM fn__require_note(p_note);

  SELECT * INTO s FROM stories x WHERE x.id = p_story_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'STORY_NOT_FOUND';
  ELSIF s.status NOT IN ('PUBLISHED', 'PROCESSING') THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;

  -- One removed while still processing never got an end time: give it one, so the expiry job
  -- deletes its media like any other's.
  UPDATE stories x SET status = 'HIDDEN', hidden_at = now(),
         published_at = COALESCE(x.published_at, now()), expires_at = COALESCE(x.expires_at, now())
  WHERE x.id = p_story_id;

  PERFORM fn__close_report(p_report_id, p_admin_id);
  INSERT INTO moderation_actions (admin_id, action, report_id, target_user_id, target_story_id, note)
  VALUES (p_admin_id, 'REMOVE_STORY', p_report_id, s.author_id, p_story_id, btrim(p_note));

  RETURN QUERY SELECT p_story_id, 'HIDDEN'::post_status;
END $$;
-- @end-function

-- @function maintenance/fn_maint_expire_stories.sql
-- Every 15 min (BR-ST-02, TRD §19.3, Kidili K3.2): stories that ended more than an hour ago (the
-- grace period: someone who opened one just before the end can finish it) become DELETED, their
-- views go and their media is queued for deletion. Every read already filters on expires_at, so
-- this is about storage, not visibility. Also stories whose media FAILED, a day on.
--
-- A story with an open report keeps its media until the report is closed, so the moderator can
-- still see what was reported (BR-ST-08); nobody else can, since it has ended.
-- One batch per call; the worker calls it until it returns 0 (Schema §6 rule 1).
CREATE OR REPLACE FUNCTION fn_maint_expire_stories(p_batch int DEFAULT 500)
RETURNS TABLE (processed int)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_ids   uuid[];
  v_media uuid[];
BEGIN
  SELECT array_agg(x.id), array_agg(x.media_id) INTO v_ids, v_media FROM (
    SELECT s.id, s.media_id FROM stories s
    WHERE ((s.status IN ('PUBLISHED', 'HIDDEN') AND s.expires_at < now() - INTERVAL '1 hour')
           OR (s.status = 'FAILED' AND s.created_at < now() - INTERVAL '1 day'))
      AND NOT EXISTS (SELECT 1 FROM reports r WHERE r.target_story_id = s.id AND r.status IN ('OPEN', 'REVIEWING'))
    ORDER BY s.expires_at NULLS FIRST
    LIMIT GREATEST(p_batch, 1)
    FOR UPDATE SKIP LOCKED
  ) x;

  IF v_ids IS NULL THEN
    RETURN QUERY SELECT 0; RETURN;
  END IF;

  UPDATE stories s SET status = 'DELETED', deleted_at = now() WHERE s.id = ANY (v_ids);
  DELETE FROM story_views v WHERE v.story_id = ANY (v_ids);
  PERFORM fn__queue_media_deletion(v_media);

  RETURN QUERY SELECT cardinality(v_ids);
END $$;
-- @end-function

-- @function maintenance/fn_maint_purge_deleted_accounts.sql
-- Daily 03:30 (BR-AC-08, Schema §11): erases accounts that have been PENDING_DELETION for over
-- 30 days. First fixes the counters the account still contributes to other users and posts
-- (follows, likes, visible comments, video views), queues every object under users/{id}/ for deletion, then
-- deletes the user row; everything that belongs to the user goes with it (foreign keys).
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
-- story's media publishes the story, for 24 hours from now (BR-ST-02, Kidili K3.2).
-- p_variants: [{ "variant": "FEED", "objectKey": "...", "width": 1080, "height": 1350,
--                "mimeType": "image/webp", "byteSize": 123456 }, ...]
-- p_duration_ms: video only (BR-CT-08), the length of the rendition that was produced. A CHECK
-- refuses it on an image and caps it at 65 s.
-- Safe to retry: a READY asset returns post_published = false. If the post was deleted while
-- processing, the variants just written are queued for deletion and nothing is published.
CREATE OR REPLACE FUNCTION fn_complete_media_processing(
  p_media_id uuid,
  p_width    int,
  p_height   int,
  p_blurhash text,
  p_variants jsonb,
  p_duration_ms int DEFAULT NULL)
RETURNS TABLE (post_id uuid, post_published boolean, author_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  m         media_assets%ROWTYPE;
  v_post_id uuid;
  v_prefix  text;
  v_rows    int;
BEGIN
  SELECT * INTO m FROM media_assets a WHERE a.id = p_media_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'MEDIA_NOT_FOUND';
  END IF;

  SELECT pm.post_id INTO v_post_id FROM post_media pm WHERE pm.media_id = p_media_id;

  IF m.status = 'DELETED' THEN
    PERFORM fn__queue_media_deletion(ARRAY[p_media_id]);
    RETURN QUERY SELECT v_post_id, false, m.owner_id; RETURN;
  ELSIF m.status = 'READY' THEN
    RETURN QUERY SELECT v_post_id, false, m.owner_id; RETURN;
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

  IF v_post_id IS NULL THEN
    UPDATE stories s SET status = 'PUBLISHED', published_at = now(), expires_at = now() + INTERVAL '24 hours'
    WHERE s.media_id = p_media_id AND s.status = 'PROCESSING';
    RETURN QUERY SELECT NULL::uuid, false, m.owner_id; RETURN;
  END IF;

  UPDATE posts p SET status = 'PUBLISHED', published_at = now()
  WHERE p.id = v_post_id AND p.status = 'PROCESSING'
    AND NOT EXISTS (SELECT 1 FROM post_media pm JOIN media_assets a ON a.id = pm.media_id
                    WHERE pm.post_id = v_post_id AND a.status <> 'READY');
  GET DIAGNOSTICS v_rows = ROW_COUNT;

  IF v_rows = 1 THEN
    UPDATE users u SET post_count = u.post_count + 1 WHERE u.id = m.owner_id;
  END IF;

  RETURN QUERY SELECT v_post_id, v_rows = 1, m.owner_id;
END $$;
-- @end-function

-- @function media/fn_fail_media_processing.sql
-- Media worker, when the decoded file is not a valid image or processing gave up (MD-03):
-- asset FAILED, and its post or story (if still PROCESSING) FAILED. Returns who to tell.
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
  END IF;

  RETURN QUERY SELECT v_post_id, m.owner_id;
END $$;
-- @end-function

-- @function safety/fn_submit_report.sql
-- POST /reports (BR-SF-02). The target must be something the viewer can see: an ACTIVE user who
-- has not blocked them, or a visible post / comment / live story (JA404 otherwise; BR-ST-08). Reporting yourself or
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

  INSERT INTO reports (reporter_id, target_type, target_post_id, target_comment_id, target_story_id,
                       reported_user_id, reason, details)
  VALUES (p_viewer_id, p_target_type,
          CASE WHEN p_target_type = 'POST' THEN p_target_id END,
          CASE WHEN p_target_type = 'COMMENT' THEN p_target_id END,
          CASE WHEN p_target_type = 'STORY' THEN p_target_id END,
          v_reported, p_reason, NULLIF(btrim(p_details), ''))
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NOT NULL THEN
    RETURN QUERY SELECT v_id, true; RETURN;
  END IF;

  RETURN QUERY
  SELECT r.id, false FROM reports r
  WHERE r.reporter_id = p_viewer_id AND r.target_type = p_target_type
    AND COALESCE(r.target_post_id, r.target_comment_id, r.target_story_id, r.reported_user_id) = p_target_id
    AND r.status IN ('OPEN', 'REVIEWING');
END $$;
-- @end-function

-- @function stories/fn_create_story.sql
-- POST /stories (BR-ST-01, Kidili K3.2). One uploaded photo or video (purpose STORY) becomes a
-- PROCESSING story; the API enqueues media_to_process after commit, and the story publishes
-- itself, for 24 hours, once its media is READY (fn_complete_media_processing). Optional text of
-- up to 200 characters is shown on it.
--
-- Idempotency-Key: a repeat with the same key and request hash returns the original story
-- (replayed = true, nothing to process); the same key with a different request is JA409.
CREATE OR REPLACE FUNCTION fn_create_story(
  p_viewer_id       uuid,
  p_media_id        uuid,
  p_text            text,
  p_idempotency_key text,
  p_request_hash    text)
RETURNS TABLE (story_id uuid, status post_status, media_to_process uuid[], replayed boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c_route constant text := 'POST /stories';
  v_replay   jsonb;
  v_story_id uuid;
  v_text     text := NULLIF(btrim(p_text), '');
  m          media_assets%ROWTYPE;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  IF p_idempotency_key IS NOT NULL THEN
    v_replay := fn__claim_idempotency_key(p_viewer_id, p_idempotency_key, c_route, p_request_hash);
    IF v_replay IS NOT NULL THEN
      RETURN QUERY
      SELECT s.id, s.status, '{}'::uuid[], true FROM stories s WHERE s.id = (v_replay->>'storyId')::uuid;
      RETURN;
    END IF;
  END IF;

  IF length(v_text) > 200 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'STORY_TEXT_TOO_LONG';
  END IF;

  SELECT * INTO m FROM media_assets a WHERE a.id = p_media_id FOR UPDATE;
  IF NOT FOUND OR m.owner_id <> p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'MEDIA_NOT_FOUND';
  END IF;
  IF m.purpose <> 'STORY' OR m.status <> 'PENDING_UPLOAD'
     OR EXISTS (SELECT 1 FROM stories s WHERE s.media_id = p_media_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'MEDIA_NOT_ATTACHABLE';
  END IF;

  INSERT INTO stories (author_id, media_id, text) VALUES (p_viewer_id, p_media_id, v_text)
  RETURNING id INTO v_story_id;
  UPDATE media_assets a SET status = 'UPLOADED', uploaded_at = now() WHERE a.id = p_media_id;

  IF p_idempotency_key IS NOT NULL THEN
    UPDATE idempotency_keys k SET response_body = jsonb_build_object('storyId', v_story_id)
    WHERE k.user_id = p_viewer_id AND k.key = p_idempotency_key;
  END IF;

  RETURN QUERY SELECT v_story_id, 'PROCESSING'::post_status, ARRAY[p_media_id], false;
END $$;
-- @end-function

-- @function stories/fn_delete_story.sql
-- DELETE /stories/:id (App Flow §16.3 step 5, Kidili K3.2): the author removes their story at
-- once, for everyone. Its views go and its media is queued for deletion. Idempotent: an already
-- deleted story is fine; a story that is not the viewer's (or does not exist) is JA404.
CREATE OR REPLACE FUNCTION fn_delete_story(p_viewer_id uuid, p_story_id uuid)
RETURNS TABLE (story_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  s stories%ROWTYPE;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  SELECT * INTO s FROM stories x WHERE x.id = p_story_id AND x.author_id = p_viewer_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'STORY_NOT_FOUND';
  END IF;

  IF s.status <> 'DELETED' THEN
    UPDATE stories x SET status = 'DELETED', deleted_at = now() WHERE x.id = p_story_id;
    DELETE FROM story_views v WHERE v.story_id = p_story_id;
    PERFORM fn__queue_media_deletion(ARRAY[s.media_id]);
  END IF;

  RETURN QUERY SELECT p_story_id;
END $$;
-- @end-function

-- @function stories/fn_get_story_tray.sql
-- GET /stories (BR-ST-04, Kidili K3.2): the Stories tab. One row per person with a live story the
-- viewer may see: the viewer first (also while their newest story is still processing, for the
-- spinner ring, App Flow §16.3 step 7), then the people they follow — unseen first, newest first,
-- seen after. "Live" = PUBLISHED and expires_at in the future; rules as fn__assert_story_visible.
-- The app also uses the authors listed here to put rings on avatars in the feed. At most 100 rows.
CREATE OR REPLACE FUNCTION fn_get_story_tray(p_viewer_id uuid)
RETURNS TABLE (
  author_id uuid, author_username citext, author_display_name varchar, author_avatar_key text,
  is_me boolean, story_count int, unseen_count int, latest_at timestamptz, processing boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  RETURN QUERY
  WITH authors AS (
    SELECT p_viewer_id AS id
    UNION
    SELECT f.following_id FROM follows f WHERE f.follower_id = p_viewer_id
  ), live AS (
    SELECT s.author_id, count(*)::int AS n,
           count(*) FILTER (WHERE NOT EXISTS (
             SELECT 1 FROM story_views v WHERE v.story_id = s.id AND v.viewer_id = p_viewer_id))::int AS unseen,
           max(s.published_at) AS latest
    FROM stories s JOIN authors a ON a.id = s.author_id
    WHERE s.status = 'PUBLISHED' AND s.expires_at > now()
    GROUP BY s.author_id
  ), mine_processing AS (
    SELECT EXISTS (SELECT 1 FROM stories s WHERE s.author_id = p_viewer_id AND s.status = 'PROCESSING'
                     AND s.created_at > now() - INTERVAL '1 day') AS busy
  )
  SELECT u.id, u.username, u.display_name, av.object_key,
         u.id = p_viewer_id,
         COALESCE(l.n, 0),
         -- Your own stories are never "unseen": the ring on yours only says you have one.
         CASE WHEN u.id = p_viewer_id THEN 0 ELSE COALESCE(l.unseen, 0) END,
         l.latest,
         u.id = p_viewer_id AND mp.busy
  FROM users u
  CROSS JOIN mine_processing mp
  LEFT JOIN live l ON l.author_id = u.id
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE u.status = 'ACTIVE'
    AND ((u.id = p_viewer_id AND (l.n IS NOT NULL OR mp.busy))
         OR (u.id <> p_viewer_id AND l.n IS NOT NULL
             AND fn__can_see_content(p_viewer_id, u.id)
             AND NOT fn__is_blocked_either_way(p_viewer_id, u.id)))
  ORDER BY u.id = p_viewer_id DESC, COALESCE(l.unseen, 0) > 0 AND u.id <> p_viewer_id DESC, l.latest DESC NULLS LAST, u.id
  LIMIT 100;
END $$;
-- @end-function

-- @function stories/fn_get_story_viewers.sql
-- GET /stories/:id/viewers (BR-ST-06, Kidili K3.2): who has seen your story, latest first, with
-- a heart for those who liked it. Only the author may ask, and only while the story exists for
-- them (not DELETED); anyone else gets JA404 STORY_NOT_FOUND. Viewers across a block either way,
-- and accounts no longer ACTIVE, are left out. Keyset on (viewed_at, viewer_id).
CREATE OR REPLACE FUNCTION fn_get_story_viewers(
  p_viewer_id   uuid,
  p_story_id    uuid,
  p_cursor_time timestamptz DEFAULT NULL,
  p_cursor_id   uuid        DEFAULT NULL,
  p_limit       int         DEFAULT 20)
RETURNS TABLE (
  user_id uuid, username citext, display_name varchar, avatar_key text, viewed_at timestamptz, liked boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c record := fn__cursor(p_cursor_time, p_cursor_id, p_limit);
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  IF NOT EXISTS (SELECT 1 FROM stories s WHERE s.id = p_story_id AND s.author_id = p_viewer_id AND s.status <> 'DELETED') THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'STORY_NOT_FOUND';
  END IF;

  RETURN QUERY
  SELECT u.id, u.username, u.display_name, av.object_key, v.viewed_at, v.liked_at IS NOT NULL
  FROM story_views v
  JOIN users u ON u.id = v.viewer_id AND u.status = 'ACTIVE'
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE v.story_id = p_story_id
    AND (v.viewed_at, v.viewer_id) < (c.cursor_time, c.cursor_id)
    AND NOT fn__is_blocked_either_way(p_viewer_id, v.viewer_id)
  ORDER BY v.viewed_at DESC, v.viewer_id DESC
  LIMIT c.page_limit;
END $$;
-- @end-function

-- @function stories/fn_get_user_stories.sql
-- GET /users/:id/stories (BR-ST-05, Kidili K3.2): one person's live stories, oldest first, as the
-- viewer plays them. Empty when there are none or the viewer may not see them (BR-ST-03: private
-- account not followed, a block either way, author not ACTIVE) — the same answer, so it says
-- nothing about why. Counts are the author's alone: view_count and like_count are NULL for others.
CREATE OR REPLACE FUNCTION fn_get_user_stories(p_viewer_id uuid, p_author_id uuid)
RETURNS TABLE (
  story_id uuid, text varchar, published_at timestamptz, expires_at timestamptz,
  view_count int, like_count int, viewed_by_me boolean, liked_by_me boolean,
  author_id uuid, author_username citext, author_display_name varchar, author_avatar_key text,
  media jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  IF NOT EXISTS (SELECT 1 FROM users u WHERE u.id = p_author_id AND u.status = 'ACTIVE')
     OR fn__is_blocked_either_way(p_viewer_id, p_author_id)
     OR NOT fn__can_see_content(p_viewer_id, p_author_id) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT s.id, s.text, s.published_at, s.expires_at,
         CASE WHEN s.author_id = p_viewer_id THEN s.view_count END,
         CASE WHEN s.author_id = p_viewer_id THEN s.like_count END,
         v.viewer_id IS NOT NULL, v.liked_at IS NOT NULL,
         u.id, u.username, u.display_name, av.object_key,
         jsonb_build_object(
           'id', ma.id, 'kind', ma.kind, 'blurhash', ma.blurhash,
           'feedKey', fv.object_key, 'thumbKey', tv.object_key,
           'posterKey', pv.object_key, 'videoKey', vv.object_key, 'durationMs', ma.duration_ms,
           'width', COALESCE(fv.width, vv.width), 'height', COALESCE(fv.height, vv.height))
  FROM stories s
  JOIN users u ON u.id = s.author_id
  JOIN media_assets ma ON ma.id = s.media_id
  LEFT JOIN story_views v ON v.story_id = s.id AND v.viewer_id = p_viewer_id
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  LEFT JOIN media_variants fv ON fv.media_id = ma.id AND fv.variant = 'FEED'
  LEFT JOIN media_variants tv ON tv.media_id = ma.id AND tv.variant = 'THUMB'
  LEFT JOIN media_variants pv ON pv.media_id = ma.id AND pv.variant = 'POSTER'
  LEFT JOIN media_variants vv ON vv.media_id = ma.id AND vv.variant = 'VIDEO_720'
  WHERE s.author_id = p_author_id AND s.status = 'PUBLISHED' AND s.expires_at > now()
  ORDER BY s.published_at, s.id;
END $$;
-- @end-function

-- @function stories/fn_set_story_like.sql
-- PUT / DELETE /stories/:id/like (BR-ST-07, Kidili K3.2). A like is a mark on the viewer's
-- story_views row, so liking also counts as seeing it. Idempotent both ways; like_count follows.
-- Only the author learns of it (the viewers list); there is no notification. Liking your own
-- story does nothing (liked = false). JA404 if not visible, for an unlike as for a like.
CREATE OR REPLACE FUNCTION fn_set_story_like(p_viewer_id uuid, p_story_id uuid, p_liked boolean)
RETURNS TABLE (liked boolean, like_count int)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_author_id uuid;
  v_rows      int;
  v_count     int;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  v_author_id := fn__assert_story_visible(p_viewer_id, p_story_id);

  IF v_author_id = p_viewer_id THEN
    RETURN QUERY SELECT false, s.like_count FROM stories s WHERE s.id = p_story_id; RETURN;
  END IF;

  IF p_liked THEN
    INSERT INTO story_views (story_id, viewer_id) VALUES (p_story_id, p_viewer_id) ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows = 1 THEN
      UPDATE stories s SET view_count = s.view_count + 1 WHERE s.id = p_story_id;
    END IF;
    UPDATE story_views v SET liked_at = now()
    WHERE v.story_id = p_story_id AND v.viewer_id = p_viewer_id AND v.liked_at IS NULL;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    UPDATE stories s SET like_count = s.like_count + v_rows WHERE s.id = p_story_id RETURNING s.like_count INTO v_count;
  ELSE
    UPDATE story_views v SET liked_at = NULL
    WHERE v.story_id = p_story_id AND v.viewer_id = p_viewer_id AND v.liked_at IS NOT NULL;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    UPDATE stories s SET like_count = s.like_count - v_rows WHERE s.id = p_story_id RETURNING s.like_count INTO v_count;
  END IF;

  RETURN QUERY SELECT p_liked, v_count;
END $$;
-- @end-function

-- @function stories/fn_view_story.sql
-- POST /stories/:id/view (BR-ST-05/06, Kidili K3.2): the viewer has seen a story. Once per person
-- (TRD §19.3): the first call adds a story_views row and +1 on stories.view_count; repeats change
-- nothing. The author's own views are not counted (counted = false). JA404 if not visible.
CREATE OR REPLACE FUNCTION fn_view_story(p_viewer_id uuid, p_story_id uuid)
RETURNS TABLE (view_count int, counted boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_author_id uuid;
  v_rows      int := 0;
  v_count     int;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  v_author_id := fn__assert_story_visible(p_viewer_id, p_story_id);

  IF v_author_id <> p_viewer_id THEN
    INSERT INTO story_views (story_id, viewer_id) VALUES (p_story_id, p_viewer_id) ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
  END IF;

  IF v_rows = 1 THEN
    UPDATE stories s SET view_count = s.view_count + 1 WHERE s.id = p_story_id RETURNING s.view_count INTO v_count;
  ELSE
    SELECT s.view_count INTO v_count FROM stories s WHERE s.id = p_story_id;
  END IF;

  RETURN QUERY SELECT v_count, v_rows = 1;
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
