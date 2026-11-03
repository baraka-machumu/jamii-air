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
