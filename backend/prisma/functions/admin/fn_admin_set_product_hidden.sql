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
