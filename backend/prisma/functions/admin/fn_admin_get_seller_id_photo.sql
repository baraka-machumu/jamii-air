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
