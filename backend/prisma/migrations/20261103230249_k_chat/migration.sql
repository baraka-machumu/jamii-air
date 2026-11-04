-- Increment K, stage K5.2 2026-11-03 (BRS §6.3, BR-CH-01…10, D-19, Schema §25): one-to-one chat.
-- One conversation per pair, each person's side of it (Chats or Requests, read and delivered
-- marks, mute, "Delete chat" for them), and the messages, with a client id so a resend is the
-- same message.

-- CreateEnum
CREATE TYPE "chat_member_state" AS ENUM ('ACTIVE', 'REQUESTED', 'DECLINED');

-- CreateEnum
CREATE TYPE "message_kind" AS ENUM ('TEXT', 'PHOTO', 'POST', 'STORY_REPLY');

-- AlterTable
ALTER TABLE "moderation_actions" ADD COLUMN     "target_message_id" UUID;

-- AlterTable
ALTER TABLE "reports" ADD COLUMN     "target_message_id" UUID;

-- CreateTable
CREATE TABLE "conversations" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "user_a" UUID NOT NULL,
    "user_b" UUID NOT NULL,
    "started_by" UUID NOT NULL,
    "last_message_id" UUID,
    "last_message_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversation_members" (
    "conversation_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "state" "chat_member_state" NOT NULL DEFAULT 'ACTIVE',
    "unread_count" INTEGER NOT NULL DEFAULT 0,
    "read_up_to" UUID,
    "delivered_up_to" UUID,
    "muted" BOOLEAN NOT NULL DEFAULT false,
    "cleared_at" TIMESTAMPTZ,
    "last_message_at" TIMESTAMPTZ,

    CONSTRAINT "conversation_members_pkey" PRIMARY KEY ("conversation_id","user_id")
);

-- CreateTable
CREATE TABLE "messages" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "conversation_id" UUID NOT NULL,
    "sender_id" UUID NOT NULL,
    "client_id" VARCHAR(64) NOT NULL,
    "kind" "message_kind" NOT NULL,
    "body" VARCHAR(2000),
    "media_id" UUID,
    "ref_post_id" UUID,
    "ref_story_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "conversations_user_b_idx" ON "conversations"("user_b");

-- CreateIndex
CREATE UNIQUE INDEX "conversations_user_a_user_b_key" ON "conversations"("user_a", "user_b");

-- CreateIndex
CREATE INDEX "conversation_members_user_id_state_last_message_at_conversa_idx" ON "conversation_members"("user_id", "state", "last_message_at" DESC, "conversation_id" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "messages_media_id_key" ON "messages"("media_id");

-- CreateIndex
CREATE INDEX "messages_conversation_id_id_idx" ON "messages"("conversation_id", "id" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "messages_sender_id_client_id_key" ON "messages"("sender_id", "client_id");

-- CreateIndex
CREATE INDEX "reports_target_message_id_idx" ON "reports"("target_message_id");

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_user_a_fkey" FOREIGN KEY ("user_a") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_user_b_fkey" FOREIGN KEY ("user_b") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_started_by_fkey" FOREIGN KEY ("started_by") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_members" ADD CONSTRAINT "conversation_members_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_members" ADD CONSTRAINT "conversation_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_media_id_fkey" FOREIGN KEY ("media_id") REFERENCES "media_assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_ref_post_id_fkey" FOREIGN KEY ("ref_post_id") REFERENCES "posts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_ref_story_id_fkey" FOREIGN KEY ("ref_story_id") REFERENCES "stories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_target_message_id_fkey" FOREIGN KEY ("target_message_id") REFERENCES "messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_target_message_id_fkey" FOREIGN KEY ("target_message_id") REFERENCES "messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ───────────── Constraints, indexes, grants (Schema §5, §9; raw SQL) ─────────────

-- One conversation per pair, stored in order (fn__chat_pair).
ALTER TABLE conversations ADD CONSTRAINT conversations_pair_ordered CHECK (user_a < user_b);
ALTER TABLE conversations ADD CONSTRAINT conversations_started_by_member CHECK (started_by IN (user_a, user_b));

ALTER TABLE conversation_members ADD CONSTRAINT conversation_members_unread_nonneg CHECK (unread_count >= 0);

-- What each kind of message carries (BR-CH-01, 06; BR-ST-07). A deleted message keeps none of it.
ALTER TABLE messages ADD CONSTRAINT messages_body_len CHECK (body IS NULL OR length(btrim(body)) BETWEEN 1 AND 2000);
ALTER TABLE messages ADD CONSTRAINT messages_client_id_format CHECK (client_id ~ '^[A-Za-z0-9_.:-]{8,64}$');
ALTER TABLE messages ADD CONSTRAINT messages_kind_shape CHECK (
  deleted_at IS NOT NULL OR CASE kind::text
    WHEN 'TEXT'        THEN body IS NOT NULL AND media_id IS NULL
    WHEN 'PHOTO'       THEN media_id IS NOT NULL
    WHEN 'POST'        THEN media_id IS NULL
    WHEN 'STORY_REPLY' THEN body IS NOT NULL AND media_id IS NULL
    ELSE false
  END);

-- A report names exactly one kind of target (BR-CH-08 adds messages).
ALTER TABLE reports DROP CONSTRAINT reports_target;
ALTER TABLE reports ADD CONSTRAINT reports_target CHECK (
  (target_type = 'USER'    AND num_nonnulls(target_post_id, target_comment_id, target_story_id, target_message_id) = 0) OR
  (target_type = 'POST'    AND num_nonnulls(target_comment_id, target_story_id, target_message_id) = 0) OR
  (target_type = 'COMMENT' AND num_nonnulls(target_post_id, target_story_id, target_message_id) = 0) OR
  (target_type = 'STORY'   AND num_nonnulls(target_post_id, target_comment_id, target_message_id) = 0) OR
  (target_type = 'MESSAGE' AND num_nonnulls(target_post_id, target_comment_id, target_story_id) = 0));

DROP INDEX reports_open_dedupe;
CREATE UNIQUE INDEX reports_open_dedupe
  ON reports (reporter_id, target_type,
              COALESCE(target_post_id, target_comment_id, target_story_id, target_message_id, reported_user_id))
  WHERE status IN ('OPEN', 'REVIEWING');

-- conversations, conversation_members and messages have no grant at all: only procedures.

-- fn_admin_list_reports gains target_message_id: a new column in RETURNS TABLE needs the old
-- version dropped first (the grants block below puts EXECUTE back).
DROP FUNCTION fn_admin_list_reports(uuid, report_status[], report_target_type, timestamptz, uuid, int);

-- @function admin/fn_admin_get_report.sql
-- GET /admin/reports/:id (App Flow §15.4): the report, a preview of the target (including hidden
-- or deleted content), other reports on the same target and the reported user's moderation
-- history. Opening an OPEN report moves it to REVIEWING. A story's preview carries its media, kept
-- while the report is open even after the story has ended (fn_maint_expire_stories; BR-ST-08).
-- A message comes with only the 10 messages before it in that chat, oldest first: the admin sees
-- what was reported and its context, never the whole conversation (BR-CH-08, BR-CH-09).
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
           ELSE jsonb_build_object('userId', ru.id, 'bio', ru.bio, 'postCount', ru.post_count)
         END,
         COALESCE((
           SELECT jsonb_agg(jsonb_build_object('reportId', o.id, 'status', o.status, 'reason', o.reason,
                    'reporterUsername', ou.username, 'createdAt', o.created_at) ORDER BY o.created_at DESC)
           FROM reports o JOIN users ou ON ou.id = o.reporter_id
           WHERE o.id <> r.id AND o.target_type = r.target_type
             AND COALESCE(o.target_post_id, o.target_comment_id, o.target_story_id, o.target_message_id, o.reported_user_id)
               = COALESCE(r.target_post_id, r.target_comment_id, r.target_story_id, r.target_message_id, r.reported_user_id)), '[]'::jsonb),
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
-- preview is its text and its thumbnail (BR-ST-08, Kidili K3.5); a message's, its text (BR-CH-08).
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
  target_post_id uuid, target_comment_id uuid, target_story_id uuid, target_message_id uuid, target_preview text, target_thumb_key text,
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
         (CASE r.target_type WHEN 'POST' THEN left(p.caption, 140)
                             WHEN 'COMMENT' THEN left(k.body, 140)
                             WHEN 'STORY' THEN st.text
                             WHEN 'MESSAGE' THEN COALESCE(left(msg.body, 140), CASE WHEN msg.kind = 'PHOTO' THEN '[photo]' END)
                             ELSE ru.display_name END)::text,
         COALESCE(tv.object_key, sv.object_key),
         (SELECT count(*)::int FROM reports o
          WHERE o.status IN ('OPEN', 'REVIEWING') AND o.target_type = r.target_type
            AND COALESCE(o.target_post_id, o.target_comment_id, o.target_story_id, o.target_message_id, o.reported_user_id)
              = COALESCE(r.target_post_id, r.target_comment_id, r.target_story_id, r.target_message_id, r.reported_user_id))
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
  WHERE r.status = ANY (v_statuses)
    AND (p_target_type IS NULL OR r.target_type = p_target_type)
    AND (r.created_at, r.id) > (v_time, v_id)
  ORDER BY r.created_at, r.id
  LIMIT v_limit;
END $$;
-- @end-function

-- @function admin/fn_admin_remove_message.sql
-- POST /admin/messages/:id/remove (BR-CH-08, Kidili K5.5): an admin removes a reported message —
-- deleted for both people, as if its sender had deleted it (body cleared, photo queued for
-- deletion). Logged in moderation_actions; closes p_report_id if given. A message already deleted
-- is JA409 INVALID_STATE.
CREATE OR REPLACE FUNCTION fn_admin_remove_message(
  p_admin_id uuid, p_message_id uuid, p_note text, p_report_id uuid DEFAULT NULL)
RETURNS TABLE (message_id uuid, conversation_id uuid, sender_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  x messages%ROWTYPE;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  PERFORM fn__require_note(p_note);

  SELECT * INTO x FROM messages m WHERE m.id = p_message_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'MESSAGE_NOT_FOUND';
  ELSIF x.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;

  UPDATE messages m SET deleted_at = now(), body = NULL WHERE m.id = p_message_id;
  IF x.media_id IS NOT NULL THEN
    PERFORM fn__queue_media_deletion(ARRAY[x.media_id]);
  END IF;

  PERFORM fn__close_report(p_report_id, p_admin_id);
  INSERT INTO moderation_actions (admin_id, action, report_id, target_user_id, target_message_id, note)
  VALUES (p_admin_id, 'REMOVE_MESSAGE', p_report_id, x.sender_id, p_message_id, btrim(p_note));

  RETURN QUERY SELECT p_message_id, x.conversation_id, x.sender_id;
END $$;
-- @end-function

-- @function chat/fn_answer_message_request.sql
-- POST /chats/:id/accept · /decline (BR-CH-04, Kidili K5.2). Accept: a request (or one deleted
-- before) moves to the viewer's Chats, and the sender may write again and sees read ticks.
-- Decline ("Delete" in Requests): it leaves Requests and is cleared for the viewer; the sender is
-- not told and still cannot send more. Block is separate (/users/:id/block). Idempotent; members
-- only, else JA404. Returns the other person, for the `request.accepted` event.
CREATE OR REPLACE FUNCTION fn_answer_message_request(p_viewer_id uuid, p_conversation_id uuid, p_accept boolean)
RETURNS TABLE (other_id uuid, state chat_member_state, changed boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_state chat_member_state;
  v_new   chat_member_state;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  SELECT cm.state INTO v_state FROM conversation_members cm
  WHERE cm.conversation_id = p_conversation_id AND cm.user_id = p_viewer_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'CONVERSATION_NOT_FOUND';
  END IF;

  IF p_accept THEN
    v_new := 'ACTIVE';
    UPDATE conversation_members cm SET state = 'ACTIVE'
    WHERE cm.conversation_id = p_conversation_id AND cm.user_id = p_viewer_id;
  ELSIF v_state = 'ACTIVE' THEN
    -- An accepted chat is not a request any more: "Delete chat" is the way to clear it.
    v_new := 'ACTIVE';
  ELSE
    v_new := 'DECLINED';
    UPDATE conversation_members cm SET state = 'DECLINED', cleared_at = now(), unread_count = 0
    WHERE cm.conversation_id = p_conversation_id AND cm.user_id = p_viewer_id;
  END IF;

  RETURN QUERY
  SELECT them.user_id, v_new, v_new IS DISTINCT FROM v_state
  FROM conversation_members them WHERE them.conversation_id = p_conversation_id AND them.user_id <> p_viewer_id;
END $$;
-- @end-function

-- @function chat/fn_delete_message.sql
-- DELETE /messages/:id (BR-CH-07, Kidili K5.2): the sender deletes their message for both people.
-- The row stays as "deleted" with its body cleared and its photo queued for deletion, so the chat
-- keeps its place. Idempotent; someone else's message, or none, is JA404. Returns the chat and the
-- other person, for the `message.deleted` event.
CREATE OR REPLACE FUNCTION fn_delete_message(p_viewer_id uuid, p_message_id uuid)
RETURNS TABLE (conversation_id uuid, other_id uuid, changed boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  x messages%ROWTYPE;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  SELECT * INTO x FROM messages m WHERE m.id = p_message_id AND m.sender_id = p_viewer_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'MESSAGE_NOT_FOUND';
  END IF;

  IF x.deleted_at IS NULL THEN
    UPDATE messages m SET deleted_at = now(), body = NULL WHERE m.id = p_message_id;
    IF x.media_id IS NOT NULL THEN
      PERFORM fn__queue_media_deletion(ARRAY[x.media_id]);
    END IF;
    -- An unread message that is gone no longer counts.
    UPDATE conversation_members cm SET unread_count = GREATEST(cm.unread_count - 1, 0)
    WHERE cm.conversation_id = x.conversation_id AND cm.user_id <> p_viewer_id
      AND (cm.read_up_to IS NULL OR cm.read_up_to < x.id) AND cm.unread_count > 0;
  END IF;

  RETURN QUERY
  SELECT x.conversation_id, them.user_id, x.deleted_at IS NULL
  FROM conversation_members them WHERE them.conversation_id = x.conversation_id AND them.user_id <> p_viewer_id;
END $$;
-- @end-function

-- @function chat/fn_get_chat_counts.sql
-- GET /chats/counts (BR-CH-05, Kidili K5.2): the badge on the Chat tab and the Requests filter's
-- count. Chats with unread messages, and requests waiting; nothing across a block.
CREATE OR REPLACE FUNCTION fn_get_chat_counts(p_viewer_id uuid)
RETURNS TABLE (unread_chats int, requests int)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  RETURN QUERY
  SELECT (count(*) FILTER (WHERE me.state = 'ACTIVE' AND me.unread_count > 0))::int,
         (count(*) FILTER (WHERE me.state = 'REQUESTED' AND (me.cleared_at IS NULL OR me.last_message_at > me.cleared_at)))::int
  FROM conversation_members me
  JOIN conversation_members them ON them.conversation_id = me.conversation_id AND them.user_id <> me.user_id
  JOIN users u ON u.id = them.user_id AND u.status = 'ACTIVE'
  WHERE me.user_id = p_viewer_id AND NOT fn__is_blocked_either_way(p_viewer_id, them.user_id);
END $$;
-- @end-function

-- @function chat/fn_get_conversation_with.sql
-- GET /chats/with/:userId and GET /chats/:id (BR-CH-01, 04, 08; Kidili K5.2): the head of a chat
-- — the other person, both sides' state, mute, the other side's read and delivered marks (only
-- once they have accepted), and whether the viewer can send now. Pass either the other person
-- (p_other_id: a chat that does not exist yet comes back with conversation_id NULL, so a profile's
-- Message button opens an empty chat) or the conversation (p_conversation_id; not a member: JA404).
-- can_send is false across a block, and after the viewer's one message while a request waits.
CREATE OR REPLACE FUNCTION fn_get_conversation_with(p_viewer_id uuid, p_other_id uuid, p_conversation_id uuid DEFAULT NULL)
RETURNS TABLE (
  conversation_id uuid, other_id uuid, other_username citext, other_display_name varchar, other_avatar_key text,
  my_state chat_member_state, their_state chat_member_state, muted boolean, unread_count int,
  their_read_up_to uuid, their_delivered_up_to uuid, can_send boolean, blocked boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_other uuid := p_other_id;
  v_conv  uuid := p_conversation_id;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  IF v_conv IS NOT NULL THEN
    SELECT them.user_id INTO v_other FROM conversation_members me
    JOIN conversation_members them ON them.conversation_id = me.conversation_id AND them.user_id <> me.user_id
    WHERE me.conversation_id = v_conv AND me.user_id = p_viewer_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'CONVERSATION_NOT_FOUND';
    END IF;
  ELSE
    IF v_other = p_viewer_id THEN
      RAISE EXCEPTION USING ERRCODE = 'JA422', MESSAGE = 'CANNOT_MESSAGE_SELF';
    END IF;
    SELECT c.id INTO v_conv FROM conversations c
    WHERE c.user_a = LEAST(p_viewer_id, v_other) AND c.user_b = GREATEST(p_viewer_id, v_other);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM users u WHERE u.id = v_other AND u.status = 'ACTIVE')
     OR EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = v_other AND b.blocked_id = p_viewer_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'USER_NOT_FOUND';
  END IF;

  RETURN QUERY
  SELECT v_conv, u.id, u.username, u.display_name, av.object_key,
         COALESCE(me.state, 'ACTIVE'), COALESCE(them.state, 'ACTIVE'), COALESCE(me.muted, false), COALESCE(me.unread_count, 0),
         CASE WHEN them.state = 'ACTIVE' THEN them.read_up_to END,
         CASE WHEN them.state = 'ACTIVE' THEN them.delivered_up_to END,
         NOT fn__is_blocked_either_way(p_viewer_id, v_other)
           AND (them.state IS NULL OR them.state = 'ACTIVE'
                OR NOT EXISTS (SELECT 1 FROM messages x WHERE x.conversation_id = v_conv AND x.sender_id = p_viewer_id)),
         fn__is_blocked_either_way(p_viewer_id, v_other)
  FROM users u
  LEFT JOIN conversation_members me ON me.conversation_id = v_conv AND me.user_id = p_viewer_id
  LEFT JOIN conversation_members them ON them.conversation_id = v_conv AND them.user_id = v_other
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE u.id = v_other;
END $$;
-- @end-function

-- @function chat/fn_get_conversations.sql
-- GET /chats?filter= (BR-CH-05, Kidili K5.2): the viewer's chats, latest message first, with the
-- other person, the last message and the unread count. ALL = the viewer's Chats (accepted ones);
-- UNREAD = those with unread messages; REQUESTS = first messages from people they do not follow
-- (BR-CH-04). A declined request, a chat deleted for the viewer with nothing new since, and a
-- chat across a block are not listed. The other person's read and delivered marks are only given
-- once they have accepted the chat: a request shows the sender no read state (Q-K8).
-- Keyset on (last_message_at, conversation_id); returns limit + 1 rows.
CREATE OR REPLACE FUNCTION fn_get_conversations(
  p_viewer_id   uuid,
  p_filter      text        DEFAULT 'ALL',
  p_cursor_time timestamptz DEFAULT NULL,
  p_cursor_id   uuid        DEFAULT NULL,
  p_limit       int         DEFAULT 20)
RETURNS TABLE (
  conversation_id uuid, last_message_at timestamptz, my_state chat_member_state, unread_count int, muted boolean,
  other_id uuid, other_username citext, other_display_name varchar, other_avatar_key text,
  last_message_id uuid, last_sender_id uuid, last_kind message_kind, last_body varchar, last_deleted boolean,
  their_read_up_to uuid, their_delivered_up_to uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c record := fn__cursor(p_cursor_time, p_cursor_id, p_limit);
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  RETURN QUERY
  SELECT me.conversation_id, me.last_message_at, me.state, me.unread_count, me.muted,
         u.id, u.username, u.display_name, av.object_key,
         lm.id, lm.sender_id, lm.kind, CASE WHEN lm.deleted_at IS NULL THEN lm.body END, lm.deleted_at IS NOT NULL,
         CASE WHEN them.state = 'ACTIVE' THEN them.read_up_to END,
         CASE WHEN them.state = 'ACTIVE' THEN them.delivered_up_to END
  FROM conversation_members me
  JOIN conversations cv ON cv.id = me.conversation_id
  JOIN conversation_members them ON them.conversation_id = me.conversation_id AND them.user_id <> me.user_id
  JOIN users u ON u.id = them.user_id AND u.status = 'ACTIVE'
  LEFT JOIN messages lm ON lm.id = cv.last_message_id
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE me.user_id = p_viewer_id
    AND CASE upper(COALESCE(p_filter, 'ALL'))
          WHEN 'REQUESTS' THEN me.state = 'REQUESTED'
          WHEN 'UNREAD' THEN me.state = 'ACTIVE' AND me.unread_count > 0
          ELSE me.state = 'ACTIVE'
        END
    AND (me.cleared_at IS NULL OR me.last_message_at > me.cleared_at)
    AND NOT fn__is_blocked_either_way(p_viewer_id, u.id)
    AND (me.last_message_at, me.conversation_id) < (c.cursor_time, c.cursor_id)
  ORDER BY me.last_message_at DESC, me.conversation_id DESC
  LIMIT c.page_limit;
END $$;
-- @end-function

-- @function chat/fn_get_messages.sql
-- GET /chats/:id/messages (BR-CH-01, 03, 06, 07; Kidili K5.2): a chat's messages, newest first,
-- older pages by the last id (message ids are UUIDv7, so they sort by time). Members only, else
-- JA404. Nothing from before the viewer deleted the chat for themselves. A message deleted for
-- everyone stays as "deleted", without its body or photo. A photo comes with its variant keys
-- (private: the API presigns them); a shared post or a replied-to story with a small preview and
-- whether the viewer can still open it.
CREATE OR REPLACE FUNCTION fn_get_messages(
  p_viewer_id       uuid,
  p_conversation_id uuid,
  p_before_id       uuid DEFAULT NULL,
  p_limit           int  DEFAULT 30)
RETURNS TABLE (
  message_id uuid, sender_id uuid, client_id varchar, kind message_kind, body varchar, created_at timestamptz,
  deleted boolean, media jsonb, ref_post jsonb, ref_story jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_cleared timestamptz;
  v_limit   int := LEAST(GREATEST(COALESCE(p_limit, 30), 1), 50) + 1;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  SELECT cm.cleared_at INTO v_cleared FROM conversation_members cm
  WHERE cm.conversation_id = p_conversation_id AND cm.user_id = p_viewer_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'CONVERSATION_NOT_FOUND';
  END IF;

  RETURN QUERY
  SELECT x.id, x.sender_id, x.client_id, x.kind, CASE WHEN x.deleted_at IS NULL THEN x.body END, x.created_at,
         x.deleted_at IS NOT NULL,
         CASE WHEN x.kind = 'PHOTO' AND x.deleted_at IS NULL THEN jsonb_build_object(
           'id', ma.id, 'status', ma.status, 'blurhash', ma.blurhash,
           'feedKey', fv.object_key, 'thumbKey', tv.object_key, 'width', fv.width, 'height', fv.height) END,
         CASE WHEN x.kind = 'POST' AND x.deleted_at IS NULL THEN jsonb_build_object(
           'postId', x.ref_post_id,
           'available', p.status = 'PUBLISHED' AND pu.status = 'ACTIVE'
                        AND NOT fn__is_blocked_either_way(p_viewer_id, p.author_id) AND fn__can_see_content(p_viewer_id, p.author_id),
           'caption', left(p.caption, 140), 'authorUsername', pu.username, 'thumbKey', ptv.object_key) END,
         CASE WHEN x.kind = 'STORY_REPLY' AND x.deleted_at IS NULL THEN jsonb_build_object(
           'storyId', x.ref_story_id,
           'available', s.status = 'PUBLISHED' AND s.expires_at > now(),
           'thumbKey', stv.object_key) END
  FROM messages x
  LEFT JOIN media_assets ma ON ma.id = x.media_id
  LEFT JOIN media_variants fv ON fv.media_id = x.media_id AND fv.variant = 'FEED'
  LEFT JOIN media_variants tv ON tv.media_id = x.media_id AND tv.variant = 'THUMB'
  LEFT JOIN posts p ON p.id = x.ref_post_id
  LEFT JOIN users pu ON pu.id = p.author_id
  LEFT JOIN post_media ppm ON ppm.post_id = p.id AND ppm.position = 0
  LEFT JOIN media_variants ptv ON ptv.media_id = ppm.media_id AND ptv.variant = 'THUMB'
  LEFT JOIN stories s ON s.id = x.ref_story_id
  LEFT JOIN media_variants stv ON stv.media_id = s.media_id AND stv.variant = 'THUMB'
  WHERE x.conversation_id = p_conversation_id
    AND (v_cleared IS NULL OR x.created_at > v_cleared)
    AND x.id < COALESCE(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)
  ORDER BY x.id DESC
  LIMIT v_limit;
END $$;
-- @end-function

-- @function chat/fn_mark_conversation_read.sql
-- POST /chats/:id/read (BR-CH-03, Kidili K5.2): the viewer has read the chat up to a message (the
-- newest when NULL). Read implies delivered. The unread count becomes what is left after it.
-- Returns the other person and the new mark, for the `message.read` event — which the API sends
-- only when the viewer has accepted the chat (a request shows no read state, BR-CH-04).
-- Members only, else JA404. Never moves a mark backwards.
CREATE OR REPLACE FUNCTION fn_mark_conversation_read(p_viewer_id uuid, p_conversation_id uuid, p_up_to uuid DEFAULT NULL)
RETURNS TABLE (other_id uuid, read_up_to uuid, my_state chat_member_state, changed boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_up_to uuid;
  v_old   uuid;
  v_state chat_member_state;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  SELECT cm.read_up_to, cm.state INTO v_old, v_state FROM conversation_members cm
  WHERE cm.conversation_id = p_conversation_id AND cm.user_id = p_viewer_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'CONVERSATION_NOT_FOUND';
  END IF;

  -- Only up to a message that is in this chat; the newest by default.
  SELECT x.id INTO v_up_to FROM messages x
  WHERE x.conversation_id = p_conversation_id AND (p_up_to IS NULL OR x.id <= p_up_to)
  ORDER BY x.id DESC LIMIT 1;
  v_up_to := GREATEST(v_up_to, v_old);

  UPDATE conversation_members cm
  SET read_up_to = v_up_to,
      delivered_up_to = GREATEST(cm.delivered_up_to, v_up_to),
      unread_count = (SELECT count(*)::int FROM messages x
                      WHERE x.conversation_id = p_conversation_id AND x.sender_id <> p_viewer_id
                        AND x.deleted_at IS NULL AND (v_up_to IS NULL OR x.id > v_up_to))
  WHERE cm.conversation_id = p_conversation_id AND cm.user_id = p_viewer_id;

  RETURN QUERY
  SELECT them.user_id, v_up_to, v_state, v_up_to IS DISTINCT FROM v_old
  FROM conversation_members them WHERE them.conversation_id = p_conversation_id AND them.user_id <> p_viewer_id;
END $$;
-- @end-function

-- @function chat/fn_mark_messages_delivered.sql
-- The viewer's phone has the latest messages (BR-CH-03, Kidili K5.2): called when the app connects
-- to the live gateway and when it receives a message. Every chat whose last message is not yet
-- marked delivered for the viewer moves up to it. Returns, per chat that changed, the sender to
-- tell (`message.delivered`) — only for chats the viewer has accepted (BR-CH-04: no state on a
-- request). Never moves a mark backwards.
CREATE OR REPLACE FUNCTION fn_mark_messages_delivered(p_viewer_id uuid)
RETURNS TABLE (conversation_id uuid, other_id uuid, delivered_up_to uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  RETURN QUERY
  WITH moved AS (
    UPDATE conversation_members cm SET delivered_up_to = cv.last_message_id
    FROM conversations cv
    WHERE cm.user_id = p_viewer_id AND cv.id = cm.conversation_id AND cv.last_message_id IS NOT NULL
      AND (cm.delivered_up_to IS NULL OR cm.delivered_up_to < cv.last_message_id)
    RETURNING cm.conversation_id, cm.delivered_up_to, cm.state
  )
  SELECT mv.conversation_id, them.user_id, mv.delivered_up_to
  FROM moved mv
  JOIN conversation_members them ON them.conversation_id = mv.conversation_id AND them.user_id <> p_viewer_id
  WHERE mv.state = 'ACTIVE';
END $$;
-- @end-function

-- @function chat/fn_send_message.sql
-- POST /chats/messages (BR-CH-01, 04, 06, 10; BR-ST-07; Kidili K5.2). Sends one message to a
-- person, starting the conversation on the first one. The procedure is the source of truth; the
-- API publishes `message.new` and queues the push after it commits (TRD §19.2).
--
-- Requests (BR-CH-04, Q-K8): a first message to someone who does not follow the sender puts the
-- chat in the recipient's Requests (REQUESTED); until they accept, the sender may not send a
-- second one (JA403 MESSAGE_REQUEST_PENDING). Replying from Requests accepts it. Someone who
-- deleted the request (DECLINED) gets nothing more until they write back themselves.
--
-- Kinds: TEXT (body); PHOTO (an upload with purpose MESSAGE, processed like a post's photo but
-- private); POST (a post both may see, BR-CH-06); STORY_REPLY (body + a live story of the
-- recipient's, BR-ST-07). A block either way is JA403 BLOCKED; yourself, JA422.
--
-- client_id (BR-CH-10): a resend with the same client id returns the first message (replayed).
CREATE OR REPLACE FUNCTION fn_send_message(
  p_sender_id    uuid,
  p_recipient_id uuid,
  p_client_id    text,
  p_kind         message_kind,
  p_body         text,
  p_media_id     uuid,
  p_post_id      uuid,
  p_story_id     uuid)
RETURNS TABLE (
  message_id uuid, conversation_id uuid, created_at timestamptz, replayed boolean,
  recipient_state chat_member_state, recipient_muted boolean, media_to_process uuid[])
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_body     text := NULLIF(btrim(p_body), '');
  v_conv     uuid;
  v_id       uuid;
  v_created  boolean := false;
  v_mine     chat_member_state;
  v_theirs   chat_member_state;
  m          media_assets%ROWTYPE;
  v_story_author uuid;
BEGIN
  PERFORM fn__assert_active_user(p_sender_id);

  -- A resend of the same message: the first answer, nothing to process again.
  SELECT x.id, x.conversation_id INTO v_id, v_conv FROM messages x
  WHERE x.sender_id = p_sender_id AND x.client_id = p_client_id;
  IF FOUND THEN
    RETURN QUERY
    SELECT v_id, v_conv, x.created_at, true, cm.state, cm.muted, '{}'::uuid[]
    FROM messages x JOIN conversation_members cm ON cm.conversation_id = v_conv AND cm.user_id = p_recipient_id
    WHERE x.id = v_id;
    RETURN;
  END IF;

  IF p_recipient_id = p_sender_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA422', MESSAGE = 'CANNOT_MESSAGE_SELF';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM users u WHERE u.id = p_recipient_id AND u.status = 'ACTIVE') THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'USER_NOT_FOUND';
  END IF;
  IF fn__is_blocked_either_way(p_sender_id, p_recipient_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA403', MESSAGE = 'BLOCKED';
  END IF;

  -- What the kind carries.
  IF length(v_body) > 2000 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'MESSAGE_TOO_LONG';
  END IF;
  IF p_kind IN ('TEXT', 'STORY_REPLY') AND v_body IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'MESSAGE_EMPTY';
  END IF;
  IF p_kind = 'PHOTO' THEN
    SELECT * INTO m FROM media_assets a WHERE a.id = p_media_id FOR UPDATE;
    IF NOT FOUND OR m.owner_id <> p_sender_id THEN
      RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'MEDIA_NOT_FOUND';
    END IF;
    IF m.purpose <> 'MESSAGE' OR m.status <> 'PENDING_UPLOAD' OR EXISTS (SELECT 1 FROM messages x WHERE x.media_id = p_media_id) THEN
      RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'MEDIA_NOT_ATTACHABLE';
    END IF;
  ELSIF p_kind = 'POST' THEN
    PERFORM fn__assert_post_visible(p_sender_id, p_post_id);
  ELSIF p_kind = 'STORY_REPLY' THEN
    v_story_author := fn__assert_story_visible(p_sender_id, p_story_id);
    IF v_story_author <> p_recipient_id THEN
      RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'STORY_NOT_FOUND';
    END IF;
  END IF;

  -- The pair's conversation, made on the first message.
  INSERT INTO conversations (user_a, user_b, started_by)
  VALUES (LEAST(p_sender_id, p_recipient_id), GREATEST(p_sender_id, p_recipient_id), p_sender_id)
  ON CONFLICT (user_a, user_b) DO NOTHING
  RETURNING id INTO v_conv;
  IF v_conv IS NOT NULL THEN
    v_created := true;
    INSERT INTO conversation_members (conversation_id, user_id, state) VALUES
      (v_conv, p_sender_id, 'ACTIVE'),
      (v_conv, p_recipient_id, CASE WHEN EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = p_recipient_id AND f.following_id = p_sender_id)
                                    THEN 'ACTIVE' ELSE 'REQUESTED' END::chat_member_state);
  ELSE
    SELECT c.id INTO v_conv FROM conversations c
    WHERE c.user_a = LEAST(p_sender_id, p_recipient_id) AND c.user_b = GREATEST(p_sender_id, p_recipient_id);
  END IF;

  SELECT cm.state INTO v_mine FROM conversation_members cm WHERE cm.conversation_id = v_conv AND cm.user_id = p_sender_id FOR UPDATE;
  SELECT cm.state INTO v_theirs FROM conversation_members cm WHERE cm.conversation_id = v_conv AND cm.user_id = p_recipient_id FOR UPDATE;

  -- Writing back from Requests (or after deleting the request) accepts it.
  IF v_mine <> 'ACTIVE' THEN
    UPDATE conversation_members cm SET state = 'ACTIVE' WHERE cm.conversation_id = v_conv AND cm.user_id = p_sender_id;
  END IF;
  -- Not accepted yet: one message only (Q-K8).
  IF NOT v_created AND v_theirs <> 'ACTIVE'
     AND EXISTS (SELECT 1 FROM messages x WHERE x.conversation_id = v_conv AND x.sender_id = p_sender_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA403', MESSAGE = 'MESSAGE_REQUEST_PENDING';
  END IF;

  INSERT INTO messages (conversation_id, sender_id, client_id, kind, body, media_id, ref_post_id, ref_story_id)
  VALUES (v_conv, p_sender_id, p_client_id, p_kind, v_body,
          CASE WHEN p_kind = 'PHOTO' THEN p_media_id END,
          CASE WHEN p_kind = 'POST' THEN p_post_id END,
          CASE WHEN p_kind = 'STORY_REPLY' THEN p_story_id END)
  RETURNING id INTO v_id;

  IF p_kind = 'PHOTO' THEN
    UPDATE media_assets a SET status = 'UPLOADED', uploaded_at = now() WHERE a.id = p_media_id;
  END IF;

  UPDATE conversations c SET last_message_id = v_id, last_message_at = now() WHERE c.id = v_conv;
  -- Both sides move up the list; the sender has read their own message.
  UPDATE conversation_members cm SET last_message_at = now(),
         read_up_to = CASE WHEN cm.user_id = p_sender_id THEN v_id ELSE cm.read_up_to END,
         delivered_up_to = CASE WHEN cm.user_id = p_sender_id THEN v_id ELSE cm.delivered_up_to END,
         unread_count = CASE WHEN cm.user_id = p_sender_id THEN 0 ELSE cm.unread_count + 1 END
  WHERE cm.conversation_id = v_conv;

  RETURN QUERY
  SELECT v_id, v_conv, x.created_at, false, cm.state, cm.muted,
         CASE WHEN p_kind = 'PHOTO' THEN ARRAY[p_media_id] ELSE '{}'::uuid[] END
  FROM messages x JOIN conversation_members cm ON cm.conversation_id = v_conv AND cm.user_id = p_recipient_id
  WHERE x.id = v_id;
END $$;
-- @end-function

-- @function chat/fn_update_conversation.sql
-- PUT / DELETE /chats/:id/mute and DELETE /chats/:id (App Flow §16.7 step 6, Kidili K5.2): the
-- viewer's own side of a chat. Mute: no pushes for it (the messages still arrive). Clear ("Delete
-- chat" for you): everything so far is gone for the viewer, and it leaves their list until a new
-- message arrives; the other person keeps theirs. NULL leaves a setting as it is. Members only,
-- else JA404.
CREATE OR REPLACE FUNCTION fn_update_conversation(p_viewer_id uuid, p_conversation_id uuid, p_muted boolean, p_clear boolean)
RETURNS TABLE (muted boolean, cleared_at timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  IF NOT EXISTS (SELECT 1 FROM conversation_members cm WHERE cm.conversation_id = p_conversation_id AND cm.user_id = p_viewer_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'CONVERSATION_NOT_FOUND';
  END IF;

  RETURN QUERY
  UPDATE conversation_members cm
  SET muted = COALESCE(p_muted, cm.muted),
      cleared_at = CASE WHEN p_clear THEN now() ELSE cm.cleared_at END,
      unread_count = CASE WHEN p_clear THEN 0 ELSE cm.unread_count END,
      read_up_to = CASE WHEN p_clear THEN COALESCE((SELECT cv.last_message_id FROM conversations cv WHERE cv.id = p_conversation_id), cm.read_up_to)
                        ELSE cm.read_up_to END
  WHERE cm.conversation_id = p_conversation_id AND cm.user_id = p_viewer_id
  RETURNING cm.muted, cm.cleared_at;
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

-- @function notifications/fn_get_message_push.sql
-- Push worker, chat (BR-CH-02, Kidili K5.3): one row per device of the message's recipient, with
-- what the push text needs. Nothing to send when the message is deleted or already read (the
-- push waits a few seconds, so a message read in the open app sends none), older than an hour,
-- the chat is muted or the request was deleted, either person is not ACTIVE, or they block each
-- other. A message request says so instead of showing its text (BR-CH-04).
CREATE OR REPLACE FUNCTION fn_get_message_push(p_message_id uuid)
RETURNS TABLE (
  conversation_id uuid, sender_username citext, kind message_kind, body varchar, is_request boolean,
  recipient_locale varchar, expo_push_token varchar, device_locale varchar)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  RETURN QUERY
  SELECT x.conversation_id, s.username, x.kind, left(x.body, 140)::varchar, cm.state = 'REQUESTED',
         r.locale, d.expo_push_token, d.locale
  FROM messages x
  JOIN users s ON s.id = x.sender_id AND s.status = 'ACTIVE'
  JOIN conversation_members cm ON cm.conversation_id = x.conversation_id AND cm.user_id <> x.sender_id
  JOIN users r ON r.id = cm.user_id AND r.status = 'ACTIVE'
  JOIN device_push_tokens d ON d.user_id = r.id
  WHERE x.id = p_message_id
    AND x.deleted_at IS NULL
    AND x.created_at > now() - INTERVAL '1 hour'
    AND (cm.read_up_to IS NULL OR cm.read_up_to < x.id)
    AND NOT cm.muted AND cm.state <> 'DECLINED'
    AND NOT fn__is_blocked_either_way(x.sender_id, r.id)
  ORDER BY d.installation_id;
END $$;
-- @end-function

-- @function safety/fn_submit_report.sql
-- POST /reports (BR-SF-02). The target must be something the viewer can see: an ACTIVE user who
-- has not blocked them, or a visible post / comment / live story (JA404 otherwise; BR-ST-08), or
-- a message the other person sent the reporter in their chat (BR-CH-08). Reporting yourself or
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
                       reported_user_id, reason, details)
  VALUES (p_viewer_id, p_target_type,
          CASE WHEN p_target_type = 'POST' THEN p_target_id END,
          CASE WHEN p_target_type = 'COMMENT' THEN p_target_id END,
          CASE WHEN p_target_type = 'STORY' THEN p_target_id END,
          CASE WHEN p_target_type = 'MESSAGE' THEN p_target_id END,
          v_reported, p_reason, NULLIF(btrim(p_details), ''))
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NOT NULL THEN
    RETURN QUERY SELECT v_id, true; RETURN;
  END IF;

  RETURN QUERY
  SELECT r.id, false FROM reports r
  WHERE r.reporter_id = p_viewer_id AND r.target_type = p_target_type
    AND COALESCE(r.target_post_id, r.target_comment_id, r.target_story_id, r.target_message_id, r.reported_user_id) = p_target_id
    AND r.status IN ('OPEN', 'REVIEWING');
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
