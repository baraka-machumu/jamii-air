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
