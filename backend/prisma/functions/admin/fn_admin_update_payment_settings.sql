-- PUT /admin/payment-settings (SUPER_ADMIN only; owner, 2026-12-02; Schema §33): the addresses the
-- gateway's callbacks may come from, Kidili's wait for the gateway's answer, and how long a PIN prompt
-- is waited for. Empty or null = the server's own. Each address must be a single IPv4 or IPv6 address,
-- at most 20 (JA422 VALIDATION_FAILED). A reason is required (JA422 NOTE_REQUIRED). Audit-logged with
-- the values before and after.
CREATE OR REPLACE FUNCTION fn_admin_update_payment_settings(
  p_admin_id             uuid,
  p_callback_allowed_ips text[],
  p_gateway_timeout_ms   integer,
  p_push_wait_seconds    integer,
  p_note                 text)
RETURNS TABLE (callback_allowed_ips text[], gateway_timeout_ms integer, push_wait_seconds integer,
               updated_at timestamptz, updated_by_name text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_ips text[];
  v_old payment_settings%ROWTYPE;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN']::admin_role[]);
  PERFORM fn__require_note(p_note);

  -- Each a host address (no /prefix), written as Postgres writes it, without repeats, in the given order.
  BEGIN
    SELECT COALESCE(array_agg(ip ORDER BY first_at), '{}') INTO v_ips
    FROM (SELECT host(btrim(x)::inet) AS ip, min(n) AS first_at
          FROM unnest(COALESCE(p_callback_allowed_ips, '{}')) WITH ORDINALITY AS t(x, n)
          WHERE btrim(x) <> ''
          GROUP BY 1) u;
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE EXCEPTION USING ERRCODE = 'JA422', MESSAGE = 'VALIDATION_FAILED';
  END;
  IF EXISTS (SELECT 1 FROM unnest(COALESCE(p_callback_allowed_ips, '{}')) x WHERE btrim(x) LIKE '%/%')
     OR cardinality(v_ips) > 20
     OR (p_gateway_timeout_ms IS NOT NULL AND p_gateway_timeout_ms NOT BETWEEN 5000 AND 60000)
     OR (p_push_wait_seconds IS NOT NULL AND p_push_wait_seconds NOT BETWEEN 60 AND 600) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA422', MESSAGE = 'VALIDATION_FAILED';
  END IF;

  SELECT * INTO v_old FROM payment_settings s WHERE s.id FOR UPDATE;
  UPDATE payment_settings s
  SET callback_allowed_ips = v_ips, gateway_timeout_ms = p_gateway_timeout_ms, push_wait_seconds = p_push_wait_seconds,
      updated_by = p_admin_id, updated_at = now()
  WHERE s.id;

  PERFORM fn__admin_audit(p_admin_id, 'PAYMENT_SETTINGS_CHANGED', 'PAYMENT_SETTINGS', NULL, jsonb_build_object(
    'note', btrim(p_note),
    'before', jsonb_build_object('callbackAllowedIps', COALESCE(v_old.callback_allowed_ips::text[], '{}'),
                                 'gatewayTimeoutMs', v_old.gateway_timeout_ms, 'pushWaitSeconds', v_old.push_wait_seconds),
    'after', jsonb_build_object('callbackAllowedIps', v_ips, 'gatewayTimeoutMs', p_gateway_timeout_ms,
                                'pushWaitSeconds', p_push_wait_seconds)));

  RETURN QUERY SELECT * FROM fn_get_payment_settings();
END $$;
