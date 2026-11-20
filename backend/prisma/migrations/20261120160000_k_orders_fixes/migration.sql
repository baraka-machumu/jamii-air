-- Increment K, stages K6c–K6f 2026-11-20 (Schema §30): what k_orders missed, found by its tests.
-- An order's notifications name the order and nothing else; an invitation to deliver names neither.

ALTER TABLE notifications DROP CONSTRAINT notifications_target;
ALTER TABLE notifications ADD CONSTRAINT notifications_target CHECK (
  (type IN ('FOLLOW', 'FOLLOW_REQUEST', 'FOLLOW_ACCEPTED', 'SELLER_APPROVED', 'SELLER_REJECTED', 'AGENT_INVITED')
     AND post_id IS NULL AND comment_id IS NULL AND order_id IS NULL) OR
  (type = 'LIKE'    AND post_id IS NOT NULL AND comment_id IS NULL AND order_id IS NULL) OR
  (type = 'COMMENT' AND post_id IS NOT NULL AND comment_id IS NOT NULL AND order_id IS NULL) OR
  (type = 'REPLY'   AND post_id IS NOT NULL AND comment_id IS NOT NULL AND order_id IS NULL) OR
  (type IN ('ORDER_PAID', 'PAYMENT_RECEIVED', 'ORDER_READY', 'ORDER_SENT', 'ORDER_DELIVERED', 'ORDER_COMPLETED',
            'ORDER_CANCELLED', 'ORDER_PROBLEM', 'REFUND_OWED', 'DELIVERY_ASSIGNED', 'DELIVERY_FAILED', 'HANDOVER_LOCKED')
     AND order_id IS NOT NULL AND post_id IS NULL AND comment_id IS NULL));

-- @function deliveries/fn_add_delivery_locations.sql
-- POST /deliveries/:orderId/locations (BR-SH-19, design §9.3; security doc SP-15): a batch of up to 20
-- positions from the assigned agent's phone while ON_THE_WAY, each { at, lat, lng, accuracyM }.
-- Points taken more than p_max_age_seconds ago or in the future (30 s of clock skew allowed), less
-- accurate than p_max_accuracy_m, or out of range are dropped, not refused. Returns how many were
-- kept and the newest kept point, which the API caches and publishes (delivery.location) to the
-- buyer and seller. Not the assigned agent: JA404 ORDER_NOT_FOUND; not on the way: JA409
-- INVALID_STATE; not an array of 1–20: JA400 LOCATIONS_INVALID.
CREATE OR REPLACE FUNCTION fn_add_delivery_locations(
  p_viewer_id        uuid,
  p_order_id         uuid,
  p_points           jsonb,
  p_max_age_seconds  int DEFAULT 120,
  p_max_accuracy_m   int DEFAULT 200)
RETURNS TABLE (order_id uuid, kept int, lat double precision, lng double precision, accuracy_m int,
               at timestamptz, buyer_id uuid, seller_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o      orders%ROWTYPE;
  v_kept int;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  IF jsonb_typeof(p_points) IS DISTINCT FROM 'array' OR jsonb_array_length(p_points) NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'LOCATIONS_INVALID';
  END IF;
  PERFORM fn__assert_delivery_agent(p_viewer_id, p_order_id, ARRAY['ON_THE_WAY']::delivery_status[]);
  SELECT x.* INTO o FROM orders x WHERE x.id = p_order_id;

  INSERT INTO delivery_locations (order_id, at, lat, lng, accuracy_m)
  SELECT p_order_id, v.at, v.lat, v.lng, v.acc
  FROM (
    SELECT CASE WHEN jsonb_typeof(e->'at') = 'string' AND (e->>'at') ~ '^\d{4}-\d{2}-\d{2}T'
                THEN (e->>'at')::timestamptz END AS at,
           CASE WHEN jsonb_typeof(e->'lat') = 'number' THEN (e->>'lat')::double precision END AS lat,
           CASE WHEN jsonb_typeof(e->'lng') = 'number' THEN (e->>'lng')::double precision END AS lng,
           CASE WHEN jsonb_typeof(e->'accuracyM') = 'number' THEN round((e->>'accuracyM')::numeric)::int END AS acc
    FROM jsonb_array_elements(p_points) e
    WHERE jsonb_typeof(e) = 'object'
  ) v
  WHERE v.at BETWEEN now() - make_interval(secs => p_max_age_seconds) AND now() + INTERVAL '30 seconds'
    AND v.lat BETWEEN -90 AND 90 AND v.lng BETWEEN -180 AND 180
    AND v.acc BETWEEN 0 AND p_max_accuracy_m;
  GET DIAGNOSTICS v_kept = ROW_COUNT;

  RETURN QUERY
  SELECT p_order_id, v_kept, l.lat, l.lng, l.accuracy_m::int, l.at, o.buyer_id, o.seller_id
  FROM (SELECT 1) one
  LEFT JOIN LATERAL (SELECT x.* FROM delivery_locations x WHERE x.order_id = p_order_id AND v_kept > 0
                     ORDER BY x.at DESC, x.id DESC LIMIT 1) l ON true;
END $$;
-- @end-function

-- @function deliveries/fn_delivery_failed.sql
-- POST /deliveries/:orderId/failed (design §9.2): the assigned agent couldn't deliver (the buyer not
-- there, a wrong address…) and says why (3–300 characters, else JA400 REASON_REQUIRED). The delivery
-- is FAILED and location sharing stops; the order stays SENT until the seller assigns it again
-- (fn_assign_delivery) or cancels it (fn_seller_cancel_paid_order). The seller is told
-- (DELIVERY_FAILED). From ASSIGNED, COLLECTED or ON_THE_WAY.
CREATE OR REPLACE FUNCTION fn_delivery_failed(p_viewer_id uuid, p_order_id uuid, p_reason text)
RETURNS TABLE (order_id uuid, delivery_status delivery_status, buyer_id uuid, seller_id uuid, notification_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o        orders%ROWTYPE;
  v_reason text := btrim(p_reason);
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  IF length(v_reason) IS NULL OR length(v_reason) NOT BETWEEN 3 AND 300 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'REASON_REQUIRED';
  END IF;
  PERFORM fn__assert_delivery_agent(p_viewer_id, p_order_id, ARRAY['ASSIGNED', 'COLLECTED', 'ON_THE_WAY']::delivery_status[]);
  SELECT x.* INTO o FROM orders x WHERE x.id = p_order_id;
  UPDATE deliveries x SET status = 'FAILED', failed_at = now(), fail_reason = v_reason, updated_at = now()
  WHERE x.order_id = o.id;
  RETURN QUERY
  SELECT o.id, 'FAILED'::delivery_status, o.buyer_id, o.seller_id,
         CASE WHEN p_viewer_id <> o.seller_id THEN fn__notify_order(o.seller_id, p_viewer_id, 'DELIVERY_FAILED', o.id) END,
         fn__order_event(o.id, 'DELIVERY', 'FAILED',
                         CASE WHEN p_viewer_id = o.seller_id THEN 'SELLER' ELSE 'AGENT' END::order_actor, p_viewer_id, v_reason);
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
