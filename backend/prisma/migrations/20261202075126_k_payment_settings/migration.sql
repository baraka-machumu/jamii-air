-- Payment settings a super-admin changes in the portal (owner, 2026-12-02; Schema §33). One row; a null
-- or empty value means the server's own setting.

-- CreateTable
CREATE TABLE "payment_settings" (
    "id" BOOLEAN NOT NULL DEFAULT true,
    "callback_allowed_ips" VARCHAR(45)[],
    "gateway_timeout_ms" INTEGER,
    "push_wait_seconds" INTEGER,
    "updated_by" UUID,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_settings_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "payment_settings" ADD CONSTRAINT "payment_settings_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "admin_users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- One row only, and the ranges the API also checks.
ALTER TABLE "payment_settings"
  ADD CONSTRAINT "payment_settings_one_row" CHECK ("id"),
  ADD CONSTRAINT "payment_settings_ips" CHECK (cardinality(COALESCE("callback_allowed_ips", '{}')) <= 20),
  ADD CONSTRAINT "payment_settings_timeout" CHECK ("gateway_timeout_ms" IS NULL OR "gateway_timeout_ms" BETWEEN 5000 AND 60000),
  ADD CONSTRAINT "payment_settings_push_wait" CHECK ("push_wait_seconds" IS NULL OR "push_wait_seconds" BETWEEN 60 AND 600);

INSERT INTO "payment_settings" ("id", "callback_allowed_ips") VALUES (true, '{}');

-- @function admin/fn_admin_update_payment_settings.sql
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
-- @end-function

-- @function payments/fn_get_payment_settings.sql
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
