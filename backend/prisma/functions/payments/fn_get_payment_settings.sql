-- The payment settings a super-admin set in the portal (Schema §33). Read by the API and the worker
-- every 30 seconds and by the portal; empty or null = the server's own setting.
CREATE OR REPLACE FUNCTION fn_get_payment_settings()
RETURNS TABLE (callback_allowed_ips text[], gateway_timeout_ms integer, push_wait_seconds integer,
               updated_at timestamptz, updated_by_name text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(s.callback_allowed_ips::text[], '{}'), s.gateway_timeout_ms, s.push_wait_seconds,
         CASE WHEN s.updated_by IS NULL THEN NULL ELSE s.updated_at END, a.display_name::text
  FROM payment_settings s
  LEFT JOIN admin_users a ON a.id = s.updated_by
  WHERE s.id;
$$;
