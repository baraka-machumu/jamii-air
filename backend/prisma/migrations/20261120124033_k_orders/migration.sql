-- Increment K, stages K6c–K6f 2026-11-20 (BRS §8.14, BR-SH-07…19; design 11; Schema §30): the cart,
-- orders, payments straight to the seller's Lipa account through the Jamii billing gateway (D-23,
-- D-24), delivery agents and live delivery tracking. No payouts or ledger. Every move is a procedure
-- that locks bill → order → attempt → options and appends an order_events row (security doc SP-06).
-- CreateEnum
CREATE TYPE "order_status" AS ENUM ('AWAITING_PAYMENT', 'PAID', 'READY_FOR_PICKUP', 'SENT', 'DELIVERED', 'COMPLETED', 'CANCELLED', 'PROBLEM_RAISED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "fulfilment" AS ENUM ('DELIVERY', 'PICKUP');

-- CreateEnum
CREATE TYPE "order_actor" AS ENUM ('BUYER', 'SELLER', 'AGENT', 'ADMIN', 'SYSTEM');

-- CreateEnum
CREATE TYPE "order_flag" AS ENUM ('REFUND_OWED', 'DOUBLE_PAID', 'HANDOVER_LOCKED');

-- CreateEnum
CREATE TYPE "order_event_kind" AS ENUM ('ORDER', 'PAYMENT', 'DELIVERY');

-- CreateEnum
CREATE TYPE "bill_status" AS ENUM ('PENDING', 'ISSUED', 'PAID', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "payment_channel" AS ENUM ('MPESA', 'MIXX', 'AIRTEL', 'HALOPESA', 'AZAMPESA', 'TPESA', 'JAMII_WALLET', 'CARD', 'QR');

-- CreateEnum
CREATE TYPE "payment_attempt_status" AS ENUM ('CREATED', 'SENT', 'PENDING_CONFIRMATION', 'SUCCEEDED', 'FAILED', 'EXPIRED', 'SUPERSEDED', 'HELD');

-- CreateEnum
CREATE TYPE "payment_result_source" AS ENUM ('CALLBACK', 'STATUS_QUERY');

-- CreateEnum
CREATE TYPE "payment_outcome" AS ENUM ('SUCCESS', 'FAILED', 'PENDING');

-- CreateEnum
CREATE TYPE "payment_result_processing" AS ENUM ('APPLIED', 'NO_CHANGE', 'HELD', 'UNMATCHED');

-- CreateEnum
CREATE TYPE "delivery_status" AS ENUM ('UNASSIGNED', 'ASSIGNED', 'COLLECTED', 'ON_THE_WAY', 'DELIVERED', 'FAILED');

-- CreateEnum
CREATE TYPE "agent_status" AS ENUM ('INVITED', 'ACTIVE', 'DECLINED', 'REMOVED');

-- AlterTable
ALTER TABLE "moderation_actions" ADD COLUMN     "target_order_id" UUID;

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "order_id" UUID;

-- CreateTable
CREATE TABLE "cart_items" (
    "user_id" UUID NOT NULL,
    "product_option_id" UUID NOT NULL,
    "quantity" SMALLINT NOT NULL,
    "added_price_tzs" BIGINT NOT NULL,
    "added_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cart_items_pkey" PRIMARY KEY ("user_id","product_option_id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "number" BIGSERIAL NOT NULL,
    "buyer_id" UUID,
    "seller_id" UUID,
    "status" "order_status" NOT NULL DEFAULT 'AWAITING_PAYMENT',
    "fulfilment" "fulfilment" NOT NULL,
    "items_tzs" BIGINT NOT NULL,
    "delivery_tzs" BIGINT NOT NULL,
    "total_tzs" BIGINT NOT NULL,
    "address" JSONB,
    "phone" VARCHAR(13) NOT NULL,
    "note" VARCHAR(300),
    "flags" "order_flag"[] DEFAULT ARRAY[]::"order_flag"[],
    "payment_due_at" TIMESTAMPTZ NOT NULL,
    "paid_at" TIMESTAMPTZ,
    "ready_at" TIMESTAMPTZ,
    "sent_at" TIMESTAMPTZ,
    "delivered_at" TIMESTAMPTZ,
    "completed_at" TIMESTAMPTZ,
    "cancelled_at" TIMESTAMPTZ,
    "cancelled_by" "order_actor",
    "cancel_reason" VARCHAR(500),
    "problem_at" TIMESTAMPTZ,
    "problem_details" VARCHAR(1000),
    "refunded_at" TIMESTAMPTZ,
    "handover_hash" BYTEA,
    "handover_sealed" BYTEA,
    "handover_tries" SMALLINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_items" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "order_id" UUID NOT NULL,
    "product_id" UUID,
    "product_option_id" UUID,
    "name" VARCHAR(80) NOT NULL,
    "option_label" VARCHAR(40),
    "cover" JSONB,
    "price_tzs" BIGINT NOT NULL,
    "quantity" SMALLINT NOT NULL,
    "position" SMALLINT NOT NULL DEFAULT 0,

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_events" (
    "id" BIGSERIAL NOT NULL,
    "order_id" UUID NOT NULL,
    "kind" "order_event_kind" NOT NULL,
    "status" VARCHAR(30) NOT NULL,
    "actor" "order_actor" NOT NULL,
    "actor_id" UUID,
    "note" VARCHAR(1000),
    "data" JSONB,
    "at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_bills" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "order_id" UUID NOT NULL,
    "reference" VARCHAR(30) NOT NULL,
    "gateway_ref" VARCHAR(64),
    "qr_payload" TEXT,
    "amount_tzs" BIGINT NOT NULL,
    "merchant_code" VARCHAR(20) NOT NULL,
    "status" "bill_status" NOT NULL DEFAULT 'PENDING',
    "tries" INTEGER NOT NULL DEFAULT 0,
    "last_error" VARCHAR(500),
    "expires_at" TIMESTAMPTZ NOT NULL,
    "issued_at" TIMESTAMPTZ,
    "paid_at" TIMESTAMPTZ,
    "request_log" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_bills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_attempts" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "bill_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "buyer_id" UUID,
    "channel" "payment_channel" NOT NULL,
    "msisdn" VARCHAR(12),
    "status" "payment_attempt_status" NOT NULL DEFAULT 'CREATED',
    "provider_ref" VARCHAR(100),
    "callback_reference" VARCHAR(100),
    "amount_tzs" BIGINT,
    "gateway_message" VARCHAR(500),
    "held_reason" VARCHAR(200),
    "request_log" JSONB,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMPTZ,
    "expires_at" TIMESTAMPTZ,
    "settled_at" TIMESTAMPTZ,

    CONSTRAINT "payment_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_results" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "source" "payment_result_source" NOT NULL,
    "callback_reference" VARCHAR(100) NOT NULL,
    "bill_reference" VARCHAR(64),
    "bill_id" UUID,
    "attempt_id" UUID,
    "outcome" "payment_outcome" NOT NULL,
    "amount_tzs" BIGINT,
    "merchant_code" VARCHAR(20),
    "transaction_ref" VARCHAR(100),
    "result_code" VARCHAR(20),
    "result_message" VARCHAR(500),
    "processing" "payment_result_processing" NOT NULL,
    "reason" VARCHAR(200),
    "source_ip" VARCHAR(45),
    "payload" JSONB,
    "received_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shop_agents" (
    "seller_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" "agent_status" NOT NULL DEFAULT 'INVITED',
    "invited_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answered_at" TIMESTAMPTZ,

    CONSTRAINT "shop_agents_pkey" PRIMARY KEY ("seller_id","user_id")
);

-- CreateTable
CREATE TABLE "deliveries" (
    "order_id" UUID NOT NULL,
    "agent_id" UUID,
    "status" "delivery_status" NOT NULL DEFAULT 'UNASSIGNED',
    "assigned_at" TIMESTAMPTZ,
    "collected_at" TIMESTAMPTZ,
    "started_at" TIMESTAMPTZ,
    "delivered_at" TIMESTAMPTZ,
    "failed_at" TIMESTAMPTZ,
    "fail_reason" VARCHAR(300),
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deliveries_pkey" PRIMARY KEY ("order_id")
);

-- CreateTable
CREATE TABLE "delivery_locations" (
    "id" BIGSERIAL NOT NULL,
    "order_id" UUID NOT NULL,
    "at" TIMESTAMPTZ NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "accuracy_m" SMALLINT NOT NULL,
    "received_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "delivery_locations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "orders_number_key" ON "orders"("number");

-- CreateIndex
CREATE INDEX "orders_buyer_id_created_at_id_idx" ON "orders"("buyer_id", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "orders_seller_id_created_at_id_idx" ON "orders"("seller_id", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "orders_created_at_id_idx" ON "orders"("created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "order_items_order_id_position_idx" ON "order_items"("order_id", "position");

-- CreateIndex
CREATE INDEX "order_events_order_id_id_idx" ON "order_events"("order_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_bills_order_id_key" ON "payment_bills"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_bills_reference_key" ON "payment_bills"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "payment_bills_gateway_ref_key" ON "payment_bills"("gateway_ref");

-- CreateIndex
CREATE UNIQUE INDEX "payment_attempts_callback_reference_key" ON "payment_attempts"("callback_reference");

-- CreateIndex
CREATE INDEX "payment_attempts_order_id_created_at_idx" ON "payment_attempts"("order_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "payment_attempts_msisdn_created_at_idx" ON "payment_attempts"("msisdn", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "payment_results_callback_reference_key" ON "payment_results"("callback_reference");

-- CreateIndex
CREATE INDEX "payment_results_received_at_id_idx" ON "payment_results"("received_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "payment_results_bill_id_idx" ON "payment_results"("bill_id");

-- CreateIndex
CREATE INDEX "shop_agents_user_id_status_idx" ON "shop_agents"("user_id", "status");

-- CreateIndex
CREATE INDEX "deliveries_agent_id_status_idx" ON "deliveries"("agent_id", "status");

-- CreateIndex
CREATE INDEX "delivery_locations_order_id_at_idx" ON "delivery_locations"("order_id", "at" DESC);

-- AddForeignKey
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_product_option_id_fkey" FOREIGN KEY ("product_option_id") REFERENCES "product_options"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("user_id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_product_option_id_fkey" FOREIGN KEY ("product_option_id") REFERENCES "product_options"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_bills" ADD CONSTRAINT "payment_bills_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "payment_bills"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_results" ADD CONSTRAINT "payment_results_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "payment_bills"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_results" ADD CONSTRAINT "payment_results_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "payment_attempts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_agents" ADD CONSTRAINT "shop_agents_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_agents" ADD CONSTRAINT "shop_agents_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "delivery_locations" ADD CONSTRAINT "delivery_locations_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "deliveries"("order_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_target_order_id_fkey" FOREIGN KEY ("target_order_id") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ───────────── Constraints, indexes, triggers (Schema §5, §9; raw SQL) ─────────────

-- Order numbers are shown as #1001 onwards.
ALTER SEQUENCE orders_number_seq RESTART WITH 1001;

-- The cart (BR-SH-07, design §4.1): 1–99 of an option per line.
ALTER TABLE cart_items ADD CONSTRAINT cart_items_quantity CHECK (quantity BETWEEN 1 AND 99);
ALTER TABLE cart_items ADD CONSTRAINT cart_items_price CHECK (added_price_tzs > 0);

-- Orders (design §5.2, §6.1, §11). Money in whole shillings (NFR-09); the total is items plus the
-- shop's one delivery fee; a delivery order has an address; the phone is +255 and 9 digits.
ALTER TABLE orders ADD CONSTRAINT orders_money CHECK (items_tzs > 0 AND delivery_tzs >= 0 AND total_tzs = items_tzs + delivery_tzs);
ALTER TABLE orders ADD CONSTRAINT orders_address CHECK (fulfilment = 'PICKUP' OR jsonb_typeof(address) = 'object');
ALTER TABLE orders ADD CONSTRAINT orders_phone CHECK (phone ~ '^\+255[0-9]{9}$');
ALTER TABLE orders ADD CONSTRAINT orders_note_len CHECK (note IS NULL OR length(note) BETWEEN 1 AND 300);
ALTER TABLE orders ADD CONSTRAINT orders_paid CHECK (status IN ('AWAITING_PAYMENT', 'CANCELLED') OR paid_at IS NOT NULL);
ALTER TABLE orders ADD CONSTRAINT orders_cancelled CHECK ((cancelled_at IS NULL) = (cancelled_by IS NULL));
ALTER TABLE orders ADD CONSTRAINT orders_problem CHECK ((problem_at IS NULL) = (problem_details IS NULL));
ALTER TABLE orders ADD CONSTRAINT orders_handover_tries CHECK (handover_tries BETWEEN 0 AND 100);
CREATE INDEX orders_awaiting_payment_idx ON orders (payment_due_at) WHERE status = 'AWAITING_PAYMENT';
CREATE INDEX orders_delivered_idx ON orders (delivered_at) WHERE status = 'DELIVERED';
CREATE INDEX orders_flags_idx ON orders USING gin (flags);
CREATE TRIGGER orders_touch_updated_at BEFORE UPDATE ON orders
  FOR EACH ROW EXECUTE FUNCTION fn__touch_updated_at();

ALTER TABLE order_items ADD CONSTRAINT order_items_quantity CHECK (quantity BETWEEN 1 AND 99 AND price_tzs > 0);
CREATE INDEX order_items_product_option_id_idx ON order_items (product_option_id);

-- Bills and attempts (design §6.2, §6.3). One live push or card attempt per order (design §5.5):
-- the procedure supersedes the old one first; the index makes a race impossible.
ALTER TABLE payment_bills ADD CONSTRAINT payment_bills_amount CHECK (amount_tzs > 0);
CREATE TRIGGER payment_bills_touch_updated_at BEFORE UPDATE ON payment_bills
  FOR EACH ROW EXECUTE FUNCTION fn__touch_updated_at();
ALTER TABLE payment_attempts ADD CONSTRAINT payment_attempts_msisdn CHECK (
  (channel IN ('CARD', 'QR') AND msisdn IS NULL) OR (channel NOT IN ('CARD', 'QR') AND msisdn ~ '^255[0-9]{9}$'));
ALTER TABLE payment_attempts ADD CONSTRAINT payment_attempts_held CHECK (status <> 'HELD' OR held_reason IS NOT NULL);
CREATE UNIQUE INDEX payment_attempts_one_live ON payment_attempts (order_id)
  WHERE status IN ('CREATED', 'SENT', 'PENDING_CONFIRMATION') AND channel <> 'QR';
CREATE INDEX payment_attempts_open_idx ON payment_attempts (expires_at) WHERE status IN ('SENT', 'PENDING_CONFIRMATION');
CREATE INDEX payment_attempts_bill_id_idx ON payment_attempts (bill_id, created_at DESC);
CREATE INDEX payment_results_unmatched_idx ON payment_results (received_at DESC, id DESC) WHERE processing IN ('UNMATCHED', 'HELD');

-- Delivery (design §9). A point is a real position; positions are kept 7 days after the delivery.
ALTER TABLE delivery_locations ADD CONSTRAINT delivery_locations_point CHECK (
  lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180 AND accuracy_m BETWEEN 0 AND 10000);

-- An order's notifications and moderation actions are found by order.
CREATE INDEX notifications_order_id_idx ON notifications (order_id) WHERE order_id IS NOT NULL;
CREATE INDEX moderation_actions_target_order_id_idx ON moderation_actions (target_order_id) WHERE target_order_id IS NOT NULL;

-- The new tables have no grant at all: only procedures (Schema §6).

-- @function admin/fn_admin_decide_order_problem.sql
-- POST /admin/orders/:id/problem/decide (BR-SH-13, design §10; SP-19): an admin closes a problem the
-- buyer raised — COMPLETED (no refund), or REFUNDED once the seller has refunded the buyer through
-- Lipa (Kidili holds no money, D-23). A note is required (JA422 NOTE_REQUIRED); written to
-- moderation_actions (DECIDE_ORDER_PROBLEM) and the timeline. Not PROBLEM_RAISED: JA409 INVALID_STATE.
CREATE OR REPLACE FUNCTION fn_admin_decide_order_problem(p_admin_id uuid, p_order_id uuid, p_refunded boolean, p_note text)
RETURNS TABLE (order_id uuid, order_status order_status, buyer_id uuid, seller_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o orders%ROWTYPE;
  v_to order_status := CASE WHEN p_refunded THEN 'REFUNDED' ELSE 'COMPLETED' END;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  PERFORM fn__require_note(p_note);
  o := fn__lock_order(p_order_id);
  IF o.status <> 'PROBLEM_RAISED' OR p_refunded IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;
  UPDATE orders x SET status = v_to,
                      completed_at = CASE WHEN p_refunded THEN x.completed_at ELSE now() END,
                      refunded_at = CASE WHEN p_refunded THEN now() ELSE x.refunded_at END,
                      handover_sealed = NULL,
                      flags = CASE WHEN p_refunded THEN array_remove(x.flags, 'REFUND_OWED') ELSE x.flags END
  WHERE x.id = o.id;
  INSERT INTO moderation_actions (admin_id, action, target_order_id, note)
  VALUES (p_admin_id, 'DECIDE_ORDER_PROBLEM', o.id, btrim(p_note));
  RETURN QUERY SELECT o.id, v_to, o.buyer_id, o.seller_id,
                      fn__order_event(o.id, 'ORDER', v_to::text, 'ADMIN', p_admin_id, btrim(p_note));
END $$;
-- @end-function

-- @function admin/fn_admin_get_order_locations.sql
-- GET /admin/orders/:id/locations (BR-SH-19; security doc SP-15, SP-19): the agent's location trail
-- for an order, oldest first — only once the buyer has raised a problem on it (JA409
-- LOCATIONS_NOT_AVAILABLE otherwise), and every look is written to the audit log
-- (ORDER_LOCATIONS_VIEWED), like an ID photo. Unknown: JA404 ORDER_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn_admin_get_order_locations(p_admin_id uuid, p_order_id uuid)
RETURNS TABLE (at timestamptz, lat double precision, lng double precision, accuracy_m int)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_problem timestamptz;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  SELECT o.problem_at INTO v_problem FROM orders o WHERE o.id = p_order_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  ELSIF v_problem IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'LOCATIONS_NOT_AVAILABLE';
  END IF;
  PERFORM fn__admin_audit(p_admin_id, 'ORDER_LOCATIONS_VIEWED', 'ORDER', p_order_id);
  RETURN QUERY
  SELECT l.at, l.lat, l.lng, l.accuracy_m::int FROM delivery_locations l
  WHERE l.order_id = p_order_id ORDER BY l.at, l.id;
END $$;
-- @end-function

-- @function admin/fn_admin_get_order.sql
-- GET /admin/orders/:id (BR-SH-13/14, design §14; security doc SP-19): an order's page in the portal —
-- the order, its items, buyer and seller (with the shop and whether it is suspended), the whole
-- timeline with every note, the bill and each attempt with the masked gateway request and answer,
-- every gateway result for the bill, the delivery and its agent, and what admins did. The agent's
-- location trail is a separate, audited read (fn_admin_get_order_locations). Unknown: JA404
-- ORDER_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn_admin_get_order(p_admin_id uuid, p_order_id uuid)
RETURNS TABLE (
  order_id uuid, number bigint, status order_status, fulfilment fulfilment, flags order_flag[],
  items_tzs bigint, delivery_tzs bigint, total_tzs bigint, address jsonb, phone varchar, note varchar,
  payment_due_at timestamptz, paid_at timestamptz, delivered_at timestamptz, completed_at timestamptz,
  cancelled_at timestamptz, cancelled_by order_actor, cancel_reason varchar, problem_at timestamptz,
  problem_details varchar, refunded_at timestamptz, handover_tries int, created_at timestamptz,
  items jsonb, buyer jsonb, seller jsonb, events jsonb, bill jsonb, attempts jsonb, results jsonb,
  delivery jsonb, history jsonb, location_points int)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  IF NOT EXISTS (SELECT 1 FROM orders o WHERE o.id = p_order_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  END IF;

  RETURN QUERY
  SELECT o.id, o.number, o.status, o.fulfilment, o.flags, o.items_tzs, o.delivery_tzs, o.total_tzs, o.address,
         o.phone, o.note, o.payment_due_at, o.paid_at, o.delivered_at, o.completed_at, o.cancelled_at,
         o.cancelled_by, o.cancel_reason, o.problem_at, o.problem_details, o.refunded_at, o.handover_tries::int,
         o.created_at,
         (SELECT COALESCE(jsonb_agg(jsonb_build_object('productId', i.product_id, 'optionId', i.product_option_id,
                   'name', i.name, 'optionLabel', i.option_label, 'cover', i.cover, 'priceTzs', i.price_tzs,
                   'quantity', i.quantity) ORDER BY i.position), '[]'::jsonb)
          FROM order_items i WHERE i.order_id = o.id),
         fn__person_json(o.buyer_id) || COALESCE((SELECT jsonb_build_object('status', u.status) FROM users u WHERE u.id = o.buyer_id), '{}'::jsonb),
         CASE WHEN s.user_id IS NOT NULL THEN fn__person_json(s.user_id) || jsonb_build_object(
           'shopName', s.shop_name, 'lipaCode', s.lipa_code, 'suspendedAt', s.suspended_at,
           'suspendedReason', s.suspended_reason) END,
         (SELECT COALESCE(jsonb_agg(jsonb_build_object('seq', e.id, 'kind', e.kind, 'status', e.status,
                   'actor', e.actor, 'actorId', e.actor_id, 'note', e.note, 'data', e.data, 'at', e.at) ORDER BY e.id), '[]'::jsonb)
          FROM order_events e WHERE e.order_id = o.id),
         (SELECT jsonb_build_object('id', b.id, 'reference', b.reference, 'gatewayRef', b.gateway_ref,
                   'amountTzs', b.amount_tzs, 'merchantCode', b.merchant_code, 'status', b.status, 'tries', b.tries,
                   'lastError', b.last_error, 'expiresAt', b.expires_at, 'issuedAt', b.issued_at, 'paidAt', b.paid_at,
                   'requestLog', b.request_log)
          FROM payment_bills b WHERE b.order_id = o.id),
         (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', a.id, 'channel', a.channel, 'msisdn', a.msisdn,
                   'status', a.status, 'providerRef', a.provider_ref, 'callbackReference', a.callback_reference,
                   'amountTzs', a.amount_tzs, 'gatewayMessage', a.gateway_message, 'heldReason', a.held_reason,
                   'requestLog', a.request_log, 'createdAt', a.created_at, 'sentAt', a.sent_at,
                   'expiresAt', a.expires_at, 'settledAt', a.settled_at) ORDER BY a.created_at), '[]'::jsonb)
          FROM payment_attempts a WHERE a.order_id = o.id),
         (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', r.id, 'source', r.source, 'reference', r.callback_reference,
                   'attemptId', r.attempt_id, 'outcome', r.outcome, 'amountTzs', r.amount_tzs,
                   'merchantCode', r.merchant_code, 'transactionRef', r.transaction_ref, 'resultCode', r.result_code,
                   'resultMessage', r.result_message, 'processing', r.processing, 'reason', r.reason,
                   'sourceIp', r.source_ip, 'payload', r.payload, 'receivedAt', r.received_at) ORDER BY r.received_at), '[]'::jsonb)
          FROM payment_results r JOIN payment_bills b ON b.id = r.bill_id WHERE b.order_id = o.id),
         (SELECT jsonb_build_object('status', d.status, 'agent', fn__person_json(d.agent_id),
                   'agentIsSeller', d.agent_id = o.seller_id, 'assignedAt', d.assigned_at, 'collectedAt', d.collected_at,
                   'startedAt', d.started_at, 'deliveredAt', d.delivered_at, 'failedAt', d.failed_at,
                   'failReason', d.fail_reason)
          FROM deliveries d WHERE d.order_id = o.id),
         (SELECT COALESCE(jsonb_agg(jsonb_build_object('action', m.action, 'note', m.note, 'adminName', ma.display_name,
                   'createdAt', m.created_at) ORDER BY m.created_at DESC), '[]'::jsonb)
          FROM moderation_actions m JOIN admin_users ma ON ma.id = m.admin_id WHERE m.target_order_id = o.id),
         (SELECT count(*)::int FROM delivery_locations l WHERE l.order_id = o.id)
  FROM orders o
  LEFT JOIN sellers s ON s.user_id = o.seller_id
  WHERE o.id = p_order_id;
END $$;
-- @end-function

-- @function admin/fn_admin_list_orders.sql
-- GET /admin/orders?status=&flag=&q=&cursor= (BR-SH-14, design §14, portal Shops → Orders): every
-- order, newest first, optionally in one state and / or with one flag (REFUND_OWED, DOUBLE_PAID,
-- HANDOVER_LOCKED). p_query matches the order number (with or without #), the shop's name, or the
-- buyer's or seller's username.
CREATE OR REPLACE FUNCTION fn_admin_list_orders(
  p_admin_id    uuid,
  p_status      order_status DEFAULT NULL,
  p_flag        order_flag   DEFAULT NULL,
  p_query       text         DEFAULT NULL,
  p_cursor_time timestamptz  DEFAULT NULL,
  p_cursor_id   uuid         DEFAULT NULL,
  p_limit       int          DEFAULT 20)
RETURNS TABLE (
  order_id uuid, number bigint, status order_status, fulfilment fulfilment, flags order_flag[],
  total_tzs bigint, item_count int, buyer_id uuid, buyer_username citext, seller_id uuid,
  seller_username citext, shop_name varchar, bill_status bill_status, delivery_status delivery_status,
  created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c       record := fn__cursor(p_cursor_time, p_cursor_id, p_limit);
  v_query text   := lower(NULLIF(btrim(p_query), ''));
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);

  RETURN QUERY
  SELECT o.id, o.number, o.status, o.fulfilment, o.flags, o.total_tzs,
         (SELECT count(*)::int FROM order_items i WHERE i.order_id = o.id),
         bu.id, bu.username, su.id, su.username, s.shop_name, b.status, d.status, o.created_at
  FROM orders o
  LEFT JOIN users bu ON bu.id = o.buyer_id
  LEFT JOIN users su ON su.id = o.seller_id
  LEFT JOIN sellers s ON s.user_id = o.seller_id
  LEFT JOIN payment_bills b ON b.order_id = o.id
  LEFT JOIN deliveries d ON d.order_id = o.id
  WHERE (p_status IS NULL OR o.status = p_status)
    AND (p_flag IS NULL OR p_flag = ANY (o.flags))
    AND (v_query IS NULL OR o.number::text = ltrim(v_query, '#')
         OR strpos(lower(s.shop_name), v_query) > 0
         OR strpos(lower(bu.username::text), v_query) > 0 OR strpos(lower(su.username::text), v_query) > 0)
    AND (o.created_at, o.id) < (c.cursor_time, c.cursor_id)
  ORDER BY o.created_at DESC, o.id DESC
  LIMIT c.page_limit;
END $$;
-- @end-function

-- @function admin/fn_admin_list_payment_results.sql
-- GET /admin/payment-results?processing=&cursor= (BR-SH-14, design §14): every gateway callback and
-- status answer Kidili recorded, newest first; p_processing UNMATCHED is the queue of callbacks that
-- named no bill of ours, HELD the ones held for review.
CREATE OR REPLACE FUNCTION fn_admin_list_payment_results(
  p_admin_id    uuid,
  p_processing  payment_result_processing DEFAULT NULL,
  p_cursor_time timestamptz               DEFAULT NULL,
  p_cursor_id   uuid                      DEFAULT NULL,
  p_limit       int                       DEFAULT 20)
RETURNS TABLE (
  result_id uuid, source payment_result_source, reference varchar, bill_reference varchar, order_id uuid,
  order_number bigint, attempt_id uuid, outcome payment_outcome, amount_tzs bigint, merchant_code varchar,
  result_code varchar, result_message varchar, processing payment_result_processing, reason varchar,
  source_ip varchar, received_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c record := fn__cursor(p_cursor_time, p_cursor_id, p_limit);
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  RETURN QUERY
  SELECT r.id, r.source, r.callback_reference, r.bill_reference, o.id, o.number, r.attempt_id, r.outcome,
         r.amount_tzs, r.merchant_code, r.result_code, r.result_message, r.processing, r.reason, r.source_ip,
         r.received_at
  FROM payment_results r
  LEFT JOIN payment_bills b ON b.id = r.bill_id
  LEFT JOIN orders o ON o.id = b.order_id
  WHERE (p_processing IS NULL OR r.processing = p_processing)
    AND (r.received_at, r.id) < (c.cursor_time, c.cursor_id)
  ORDER BY r.received_at DESC, r.id DESC
  LIMIT c.page_limit;
END $$;
-- @end-function

-- @function admin/fn_admin_list_payments.sql
-- GET /admin/payments?status=&flag=&cursor= (BR-SH-14, design §14, portal Shops → Payments): payment
-- attempts, newest first — the queues are p_status HELD (wrong amount or merchant), and p_flag
-- DOUBLE_PAID or REFUND_OWED on the order. Each with its order, the buyer and the shop.
CREATE OR REPLACE FUNCTION fn_admin_list_payments(
  p_admin_id    uuid,
  p_status      payment_attempt_status DEFAULT NULL,
  p_flag        order_flag             DEFAULT NULL,
  p_cursor_time timestamptz            DEFAULT NULL,
  p_cursor_id   uuid                   DEFAULT NULL,
  p_limit       int                    DEFAULT 20)
RETURNS TABLE (
  attempt_id uuid, order_id uuid, order_number bigint, order_status order_status, flags order_flag[],
  channel payment_channel, status payment_attempt_status, amount_tzs bigint, bill_amount_tzs bigint,
  held_reason varchar, gateway_message varchar, buyer_username citext, shop_name varchar,
  created_at timestamptz, settled_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c record := fn__cursor(p_cursor_time, p_cursor_id, p_limit);
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  RETURN QUERY
  SELECT a.id, o.id, o.number, o.status, o.flags, a.channel, a.status, a.amount_tzs, b.amount_tzs,
         a.held_reason, a.gateway_message, bu.username, s.shop_name, a.created_at, a.settled_at
  FROM payment_attempts a
  JOIN orders o ON o.id = a.order_id
  JOIN payment_bills b ON b.id = a.bill_id
  LEFT JOIN users bu ON bu.id = o.buyer_id
  LEFT JOIN sellers s ON s.user_id = o.seller_id
  WHERE (p_status IS NULL OR a.status = p_status)
    AND (p_flag IS NULL OR p_flag = ANY (o.flags))
    AND (a.created_at, a.id) < (c.cursor_time, c.cursor_id)
  ORDER BY a.created_at DESC, a.id DESC
  LIMIT c.page_limit;
END $$;
-- @end-function

-- @function admin/fn_admin_record_refund.sql
-- POST /admin/orders/:id/refund-recorded (BR-SH-14, design §10; D-23; SP-19): an admin records that
-- the seller refunded what was owed (a paid order they cancelled, a late payment with no stock, a
-- second payment). REFUND_OWED is cleared; a cancelled order becomes REFUNDED, any other keeps its
-- state (DOUBLE_PAID stays as history). A note is required (JA422 NOTE_REQUIRED); written to
-- moderation_actions (RECORD_REFUND) and the timeline. Nothing owed: JA409 INVALID_STATE.
CREATE OR REPLACE FUNCTION fn_admin_record_refund(p_admin_id uuid, p_order_id uuid, p_note text)
RETURNS TABLE (order_id uuid, order_status order_status, flags order_flag[], buyer_id uuid, seller_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o orders%ROWTYPE;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  PERFORM fn__require_note(p_note);
  o := fn__lock_order(p_order_id);
  IF NOT 'REFUND_OWED' = ANY (o.flags) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;
  UPDATE orders x SET flags = array_remove(x.flags, 'REFUND_OWED'), refunded_at = now(),
                      status = CASE WHEN x.status = 'CANCELLED' THEN 'REFUNDED' ELSE x.status END
  WHERE x.id = o.id
  RETURNING x.status, x.flags INTO o.status, o.flags;
  INSERT INTO moderation_actions (admin_id, action, target_order_id, note)
  VALUES (p_admin_id, 'RECORD_REFUND', o.id, btrim(p_note));
  RETURN QUERY SELECT o.id, o.status, o.flags, o.buyer_id, o.seller_id,
                      fn__order_event(o.id, 'ORDER', 'REFUND_RECORDED', 'ADMIN', p_admin_id, btrim(p_note));
END $$;
-- @end-function

-- @function admin/fn_admin_resolve_payment.sql
-- POST /admin/payments/:id/resolve (BR-SH-14, design §6.3 HELD; security doc SP-05, SP-19): an admin
-- who compared a HELD payment with the gateway's record decides it. Succeeded → it settles like any
-- success (fn__settle_success: paid, paid late, or a refund owed); failed → FAILED. A note is required
-- (JA422 NOTE_REQUIRED); written to moderation_actions (RESOLVE_PAYMENT) and the order's timeline.
-- Not HELD: JA409 INVALID_STATE; unknown: JA404 PAYMENT_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn_admin_resolve_payment(
  p_admin_id      uuid,
  p_attempt_id    uuid,
  p_succeeded     boolean,
  p_note          text,
  p_handover_hash bytea,
  p_handover_seal bytea)
RETURNS TABLE (attempt_id uuid, status payment_attempt_status, order_id uuid, order_status order_status,
               flags order_flag[], buyer_id uuid, seller_id uuid, notification_ids uuid[], seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  a       payment_attempts%ROWTYPE;
  v_notes uuid[] := '{}';
  v_seq   bigint;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  PERFORM fn__require_note(p_note);
  SELECT x.* INTO a FROM payment_attempts x WHERE x.id = p_attempt_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'PAYMENT_NOT_FOUND';
  END IF;
  PERFORM fn__lock_order(a.order_id);
  SELECT x.* INTO a FROM payment_attempts x WHERE x.id = p_attempt_id FOR UPDATE;
  IF a.status <> 'HELD' OR p_succeeded IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;

  IF p_succeeded THEN
    SELECT s.notification_ids, s.seq INTO v_notes, v_seq
    FROM fn__settle_success(a.order_id, a.id, a.callback_reference, a.amount_tzs, 'ADMIN', p_admin_id,
                            p_handover_hash, p_handover_seal) s;
  ELSE
    UPDATE payment_attempts x SET status = 'FAILED', settled_at = now() WHERE x.id = a.id;
    v_seq := fn__order_event(a.order_id, 'PAYMENT', 'FAILED', 'ADMIN', p_admin_id, btrim(p_note),
                             jsonb_build_object('attemptId', a.id));
  END IF;
  INSERT INTO moderation_actions (admin_id, action, target_order_id, note)
  VALUES (p_admin_id, 'RESOLVE_PAYMENT', a.order_id, btrim(p_note));

  RETURN QUERY
  SELECT x.id, x.status, o.id, o.status, o.flags, o.buyer_id, o.seller_id, v_notes, v_seq
  FROM payment_attempts x JOIN orders o ON o.id = x.order_id WHERE x.id = a.id;
END $$;
-- @end-function

-- @function admin/fn_admin_unlock_handover.sql
-- POST /admin/orders/:id/handover/unlock (BR-SH-18; SP-19): an admin lets the handover be tried again
-- after five wrong codes, when the seller cannot (the count starts over). A note is required (JA422
-- NOTE_REQUIRED); written to moderation_actions (UNLOCK_HANDOVER) and the timeline. Not locked: JA409
-- INVALID_STATE.
CREATE OR REPLACE FUNCTION fn_admin_unlock_handover(p_admin_id uuid, p_order_id uuid, p_note text)
RETURNS TABLE (order_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o orders%ROWTYPE;
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);
  PERFORM fn__require_note(p_note);
  o := fn__lock_order(p_order_id);
  IF NOT 'HANDOVER_LOCKED' = ANY (o.flags) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;
  UPDATE orders x SET flags = array_remove(x.flags, 'HANDOVER_LOCKED'), handover_tries = 0 WHERE x.id = o.id;
  INSERT INTO moderation_actions (admin_id, action, target_order_id, note)
  VALUES (p_admin_id, 'UNLOCK_HANDOVER', o.id, btrim(p_note));
  RETURN QUERY SELECT o.id, fn__order_event(o.id, 'DELIVERY', 'HANDOVER_UNLOCKED', 'ADMIN', p_admin_id, btrim(p_note));
END $$;
-- @end-function

-- @function deliveries/fn__assert_delivery_agent.sql
-- The delivery an agent acts on (design §9; security doc SP-08): locks the order and its delivery and
-- checks the viewer is the one assigned to it, and that the delivery is in one of p_states. Another
-- person's, or no delivery: JA404 ORDER_NOT_FOUND; the wrong state: JA409 INVALID_STATE.
CREATE OR REPLACE FUNCTION fn__assert_delivery_agent(p_viewer_id uuid, p_order_id uuid, p_states delivery_status[])
RETURNS deliveries
LANGUAGE plpgsql VOLATILE
SET search_path = public, pg_temp
AS $$
DECLARE
  d deliveries%ROWTYPE;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__lock_order(p_order_id);
  SELECT x.* INTO d FROM deliveries x WHERE x.order_id = p_order_id FOR UPDATE;
  IF NOT FOUND OR d.agent_id IS DISTINCT FROM p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  ELSIF NOT d.status = ANY (p_states) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;
  RETURN d;
END $$;
-- @end-function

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

-- @function deliveries/fn_answer_agent_invite.sql
-- POST /me/agent-invites/:sellerId/accept · /decline (BR-SH-17, design §9.1): the invited person
-- becomes the shop's delivery agent, or declines. No invitation waiting: JA404 INVITE_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn_answer_agent_invite(p_viewer_id uuid, p_seller_id uuid, p_accept boolean)
RETURNS TABLE (seller_id uuid, status agent_status)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  UPDATE shop_agents a SET status = CASE WHEN p_accept THEN 'ACTIVE' ELSE 'DECLINED' END::agent_status, answered_at = now()
  WHERE a.seller_id = p_seller_id AND a.user_id = p_viewer_id AND a.status = 'INVITED';
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'INVITE_NOT_FOUND';
  END IF;
  RETURN QUERY SELECT p_seller_id, CASE WHEN p_accept THEN 'ACTIVE' ELSE 'DECLINED' END::agent_status;
END $$;
-- @end-function

-- @function deliveries/fn_assign_delivery.sql
-- POST /orders/:id/assign (BR-SH-17, design §9.1–§9.2): the seller hands a paid delivery order to one
-- of their active agents, or to themselves (p_agent_id null or the seller). Allowed while the parcel
-- is still at the shop — UNASSIGNED or ASSIGNED (reassigning) — or after the agent couldn't deliver
-- (FAILED: try again). The agent is told (DELIVERY_ASSIGNED). Refusals: JA404 ORDER_NOT_FOUND (not
-- this seller's); JA409 INVALID_STATE (not a paid delivery order, or already collected); JA404
-- AGENT_NOT_FOUND (not an active agent of this shop).
CREATE OR REPLACE FUNCTION fn_assign_delivery(p_viewer_id uuid, p_order_id uuid, p_agent_id uuid)
RETURNS TABLE (order_id uuid, delivery_status delivery_status, agent_id uuid, buyer_id uuid, notification_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o       orders%ROWTYPE;
  d       deliveries%ROWTYPE;
  v_agent uuid := COALESCE(p_agent_id, p_viewer_id);
  v_note  uuid;
  v_seq   bigint;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_selling(p_viewer_id, false);
  o := fn__lock_order(p_order_id);
  IF o.seller_id IS DISTINCT FROM p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  END IF;
  SELECT x.* INTO d FROM deliveries x WHERE x.order_id = o.id FOR UPDATE;
  IF NOT FOUND OR o.status NOT IN ('PAID', 'SENT') OR d.status NOT IN ('UNASSIGNED', 'ASSIGNED', 'FAILED')
     OR (o.status = 'SENT' AND d.status <> 'FAILED') THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;
  IF v_agent <> p_viewer_id AND NOT EXISTS (
       SELECT 1 FROM shop_agents a JOIN users u ON u.id = a.user_id AND u.status = 'ACTIVE'
       WHERE a.seller_id = p_viewer_id AND a.user_id = v_agent AND a.status = 'ACTIVE') THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'AGENT_NOT_FOUND';
  END IF;

  UPDATE deliveries x SET agent_id = v_agent, status = 'ASSIGNED', assigned_at = now(), collected_at = NULL,
                          started_at = NULL, failed_at = NULL, fail_reason = NULL, updated_at = now()
  WHERE x.order_id = o.id;
  -- After a failed delivery the parcel is back at the shop: the order is PAID again.
  IF o.status = 'SENT' THEN
    UPDATE orders x SET status = 'PAID', sent_at = NULL WHERE x.id = o.id;
  END IF;
  v_seq := fn__order_event(o.id, 'DELIVERY', 'ASSIGNED', 'SELLER', p_viewer_id, NULL,
                           jsonb_build_object('agentId', v_agent, 'self', v_agent = p_viewer_id));
  IF v_agent <> p_viewer_id THEN
    v_note := fn__notify_order(v_agent, p_viewer_id, 'DELIVERY_ASSIGNED', o.id);
  END IF;
  RETURN QUERY SELECT o.id, 'ASSIGNED'::delivery_status, v_agent, o.buyer_id, v_note, v_seq;
END $$;
-- @end-function

-- @function deliveries/fn_delivery_collected.sql
-- POST /deliveries/:orderId/collected (design §9.2, App Flow §16.9 step 6): the assigned agent has
-- the parcel. The delivery is COLLECTED and the order SENT; the buyer is told (ORDER_SENT). Only
-- from ASSIGNED, and only while the order is PAID (a problem raised or a cancellation stops it:
-- JA409 INVALID_STATE).
CREATE OR REPLACE FUNCTION fn_delivery_collected(p_viewer_id uuid, p_order_id uuid)
RETURNS TABLE (order_id uuid, delivery_status delivery_status, order_status order_status, buyer_id uuid,
               seller_id uuid, notification_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o     orders%ROWTYPE;
  v_seq bigint;
BEGIN
  PERFORM fn__assert_delivery_agent(p_viewer_id, p_order_id, ARRAY['ASSIGNED']::delivery_status[]);
  SELECT x.* INTO o FROM orders x WHERE x.id = p_order_id;
  IF o.status <> 'PAID' THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;
  UPDATE deliveries x SET status = 'COLLECTED', collected_at = now(), updated_at = now() WHERE x.order_id = o.id;
  UPDATE orders x SET status = 'SENT', sent_at = now() WHERE x.id = o.id;
  PERFORM fn__order_event(o.id, 'DELIVERY', 'COLLECTED', CASE WHEN p_viewer_id = o.seller_id THEN 'SELLER' ELSE 'AGENT' END::order_actor, p_viewer_id);
  v_seq := fn__order_event(o.id, 'ORDER', 'SENT', CASE WHEN p_viewer_id = o.seller_id THEN 'SELLER' ELSE 'AGENT' END::order_actor, p_viewer_id);
  RETURN QUERY SELECT o.id, 'COLLECTED'::delivery_status, 'SENT'::order_status, o.buyer_id, o.seller_id,
                      fn__notify_order(o.buyer_id, COALESCE(o.seller_id, p_viewer_id), 'ORDER_SENT', o.id), v_seq;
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

-- @function deliveries/fn_delivery_handover.sql
-- POST /deliveries/:orderId/handover (BR-SH-18, design §9.4; security doc SP-16): the buyer's 4-digit
-- code marks the order delivered. The API sends the code's HMAC (keyed with its own secret), never
-- the code. Who may try:
--   a delivery order — the assigned agent (or the seller delivering it), once the parcel is
--   COLLECTED or ON_THE_WAY and the order SENT;
--   a pick-up order — the seller, once it is PAID or READY_FOR_PICKUP.
-- Right → DELIVERED: the order and delivery are DELIVERED, the sealed copy of the code is erased,
-- location sharing stops, and the buyer (and the seller, when an agent delivered) are told.
-- Wrong → the try is counted and result WRONG_CODE with tries_left; the p_max_tries-th wrong code
-- locks the handover (HANDOVER_LOCKED flag, the seller told) until the seller or an admin unlocks it.
-- A wrong code is an answer, not an error, so the count is kept. Locked already: result LOCKED.
-- Not theirs: JA404 ORDER_NOT_FOUND; the wrong state: JA409 INVALID_STATE.
CREATE OR REPLACE FUNCTION fn_delivery_handover(p_viewer_id uuid, p_order_id uuid, p_code_hash bytea, p_max_tries int DEFAULT 5)
RETURNS TABLE (result text, tries_left int, order_id uuid, order_status order_status, buyer_id uuid,
               seller_id uuid, notification_ids uuid[], seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o       orders%ROWTYPE;
  d       deliveries%ROWTYPE;
  v_actor order_actor;
  v_seq   bigint;
  v_notes uuid[];
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  o := fn__lock_order(p_order_id);
  SELECT x.* INTO d FROM deliveries x WHERE x.order_id = o.id FOR UPDATE;

  IF o.fulfilment = 'PICKUP' THEN
    IF o.seller_id IS DISTINCT FROM p_viewer_id THEN
      RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
    ELSIF o.status NOT IN ('PAID', 'READY_FOR_PICKUP') THEN
      RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
    END IF;
    v_actor := 'SELLER';
  ELSE
    IF d.agent_id IS DISTINCT FROM p_viewer_id THEN
      RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
    ELSIF o.status <> 'SENT' OR d.status NOT IN ('COLLECTED', 'ON_THE_WAY') THEN
      RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
    END IF;
    v_actor := CASE WHEN p_viewer_id = o.seller_id THEN 'SELLER' ELSE 'AGENT' END;
  END IF;

  IF 'HANDOVER_LOCKED' = ANY (o.flags) THEN
    RETURN QUERY SELECT 'LOCKED', 0, o.id, o.status, o.buyer_id, o.seller_id, '{}'::uuid[], NULL::bigint;
    RETURN;
  END IF;

  IF p_code_hash IS NULL OR o.handover_hash IS NULL OR p_code_hash <> o.handover_hash THEN
    UPDATE orders x SET handover_tries = x.handover_tries + 1,
                        flags = CASE WHEN x.handover_tries + 1 >= p_max_tries
                                     THEN ARRAY(SELECT DISTINCT unnest(x.flags || 'HANDOVER_LOCKED'::order_flag) ORDER BY 1)
                                     ELSE x.flags END
    WHERE x.id = o.id
    RETURNING x.handover_tries INTO o.handover_tries;
    IF o.handover_tries >= p_max_tries THEN
      v_seq := fn__order_event(o.id, 'DELIVERY', 'HANDOVER_LOCKED', v_actor, p_viewer_id);
      v_notes := array_remove(ARRAY[fn__notify_order(o.seller_id, COALESCE(o.buyer_id, o.seller_id), 'HANDOVER_LOCKED', o.id)], NULL);
      RETURN QUERY SELECT 'LOCKED', 0, o.id, o.status, o.buyer_id, o.seller_id, v_notes, v_seq;
    ELSE
      v_seq := fn__order_event(o.id, 'DELIVERY', 'WRONG_CODE', v_actor, p_viewer_id);
      RETURN QUERY SELECT 'WRONG_CODE', p_max_tries - o.handover_tries, o.id, o.status, o.buyer_id, o.seller_id,
                          '{}'::uuid[], v_seq;
    END IF;
    RETURN;
  END IF;

  UPDATE orders x SET status = 'DELIVERED', delivered_at = now(), handover_sealed = NULL WHERE x.id = o.id;
  UPDATE deliveries x SET status = 'DELIVERED', delivered_at = now(), updated_at = now() WHERE x.order_id = o.id;
  PERFORM fn__order_event(o.id, 'DELIVERY', 'DELIVERED', v_actor, p_viewer_id);
  v_seq := fn__order_event(o.id, 'ORDER', 'DELIVERED', v_actor, p_viewer_id);
  v_notes := array_remove(ARRAY[
    fn__notify_order(o.buyer_id, o.seller_id, 'ORDER_DELIVERED', o.id),
    CASE WHEN v_actor = 'AGENT' THEN fn__notify_order(o.seller_id, o.buyer_id, 'ORDER_DELIVERED', o.id) END], NULL);
  RETURN QUERY SELECT 'DELIVERED', p_max_tries - o.handover_tries, o.id, 'DELIVERED'::order_status, o.buyer_id,
                      o.seller_id, v_notes, v_seq;
END $$;
-- @end-function

-- @function deliveries/fn_delivery_start.sql
-- POST /deliveries/:orderId/start (design §9.2–§9.3): the assigned agent sets off with a collected
-- parcel; the delivery is ON_THE_WAY and the agent's app starts sending its location
-- (fn_add_delivery_locations). Only from COLLECTED, while the order is SENT.
CREATE OR REPLACE FUNCTION fn_delivery_start(p_viewer_id uuid, p_order_id uuid)
RETURNS TABLE (order_id uuid, delivery_status delivery_status, buyer_id uuid, seller_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o orders%ROWTYPE;
BEGIN
  PERFORM fn__assert_delivery_agent(p_viewer_id, p_order_id, ARRAY['COLLECTED']::delivery_status[]);
  SELECT x.* INTO o FROM orders x WHERE x.id = p_order_id;
  IF o.status <> 'SENT' THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;
  UPDATE deliveries x SET status = 'ON_THE_WAY', started_at = now(), updated_at = now() WHERE x.order_id = o.id;
  RETURN QUERY SELECT o.id, 'ON_THE_WAY'::delivery_status, o.buyer_id, o.seller_id,
                      fn__order_event(o.id, 'DELIVERY', 'ON_THE_WAY',
                                      CASE WHEN p_viewer_id = o.seller_id THEN 'SELLER' ELSE 'AGENT' END::order_actor, p_viewer_id);
END $$;
-- @end-function

-- @function deliveries/fn_get_delivery_location.sql
-- GET /orders/:id/location (BR-SH-19, design §9.3): where the parcel was last seen while ON_THE_WAY,
-- for the buyer and the seller only (security doc SP-15) — the newest point and its time, and the
-- buyer's pin when they set one, so the app can say how far away. Nothing while not on the way (the
-- row has nulls). Anyone else, or a pick-up order: JA404 ORDER_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn_get_delivery_location(p_viewer_id uuid, p_order_id uuid)
RETURNS TABLE (
  order_id uuid, delivery_status delivery_status, lat double precision, lng double precision,
  accuracy_m int, at timestamptz, destination_lat double precision, destination_lng double precision)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  IF NOT EXISTS (SELECT 1 FROM orders o JOIN deliveries d ON d.order_id = o.id
                 WHERE o.id = p_order_id AND (o.buyer_id = p_viewer_id OR o.seller_id = p_viewer_id)) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  END IF;
  RETURN QUERY
  SELECT o.id, d.status, l.lat, l.lng, l.accuracy_m::int, l.at,
         (o.address->>'lat')::double precision, (o.address->>'lng')::double precision
  FROM orders o
  JOIN deliveries d ON d.order_id = o.id
  LEFT JOIN LATERAL (SELECT x.* FROM delivery_locations x WHERE x.order_id = o.id AND d.status = 'ON_THE_WAY'
                     ORDER BY x.at DESC, x.id DESC LIMIT 1) l ON true
  WHERE o.id = p_order_id;
END $$;
-- @end-function

-- @function deliveries/fn_get_my_agent_shops.sql
-- GET /me/agent-invites (BR-SH-17, App Flow §16.9 step 6): the shops that invited the viewer to
-- deliver, or that they deliver for — invitations first. A suspended shop is still listed (open
-- deliveries continue).
CREATE OR REPLACE FUNCTION fn_get_my_agent_shops(p_viewer_id uuid)
RETURNS TABLE (
  seller_id uuid, shop_name varchar, username citext, avatar_key text, status agent_status,
  invited_at timestamptz, answered_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  RETURN QUERY
  SELECT s.user_id, s.shop_name, u.username, av.object_key, a.status, a.invited_at, a.answered_at
  FROM shop_agents a
  JOIN sellers s ON s.user_id = a.seller_id
  JOIN users u ON u.id = a.seller_id AND u.status = 'ACTIVE'
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE a.user_id = p_viewer_id AND a.status IN ('INVITED', 'ACTIVE')
  ORDER BY CASE a.status WHEN 'INVITED' THEN 0 ELSE 1 END, a.invited_at DESC, s.user_id;
END $$;
-- @end-function

-- @function deliveries/fn_get_my_deliveries.sql
-- GET /me/deliveries (BR-SH-17, App Flow §16.9 step 6): the deliveries assigned to the viewer, open
-- ones (ASSIGNED, COLLECTED, ON_THE_WAY) first by when they were assigned, then — with
-- p_open_only false — the last 50 finished ones. Each with what the agent needs on the road: the
-- shop, the buyer's name, phone and address, how many items.
CREATE OR REPLACE FUNCTION fn_get_my_deliveries(p_viewer_id uuid, p_open_only boolean DEFAULT true)
RETURNS TABLE (
  order_id uuid, number bigint, delivery_status delivery_status, order_status order_status, shop jsonb,
  buyer jsonb, phone varchar, address jsonb, item_count int, assigned_at timestamptz, updated_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  RETURN QUERY
  SELECT x.* FROM (
    SELECT o.id, o.number, d.status, o.status,
           jsonb_build_object('sellerId', s.user_id, 'shopName', s.shop_name),
           fn__person_json(o.buyer_id), o.phone, o.address,
           (SELECT count(*)::int FROM order_items i WHERE i.order_id = o.id), d.assigned_at, d.updated_at
    FROM deliveries d JOIN orders o ON o.id = d.order_id
    LEFT JOIN sellers s ON s.user_id = o.seller_id
    WHERE d.agent_id = p_viewer_id AND d.status IN ('ASSIGNED', 'COLLECTED', 'ON_THE_WAY')
    ORDER BY d.assigned_at, o.id
  ) x
  UNION ALL
  SELECT y.* FROM (
    SELECT o.id, o.number, d.status, o.status,
           jsonb_build_object('sellerId', s.user_id, 'shopName', s.shop_name),
           fn__person_json(o.buyer_id), NULL::varchar, NULL::jsonb,
           (SELECT count(*)::int FROM order_items i WHERE i.order_id = o.id), d.assigned_at, d.updated_at
    FROM deliveries d JOIN orders o ON o.id = d.order_id
    LEFT JOIN sellers s ON s.user_id = o.seller_id
    WHERE NOT p_open_only AND d.agent_id = p_viewer_id AND d.status IN ('DELIVERED', 'FAILED')
    ORDER BY d.updated_at DESC, o.id
    LIMIT 50
  ) y;
END $$;
-- @end-function

-- @function deliveries/fn_get_shop_agents.sql
-- GET /me/shop/agents (BR-SH-17, App Flow §16.9 step 5): the seller's agents and invitations, active
-- first, then invited, then declined; removed ones are left out. Each with how many deliveries they
-- have open for this shop.
CREATE OR REPLACE FUNCTION fn_get_shop_agents(p_viewer_id uuid)
RETURNS TABLE (
  user_id uuid, username citext, display_name varchar, avatar_key text, status agent_status,
  invited_at timestamptz, answered_at timestamptz, open_deliveries int)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_selling(p_viewer_id, false);
  RETURN QUERY
  SELECT u.id, u.username, u.display_name, av.object_key, a.status, a.invited_at, a.answered_at,
         (SELECT count(*)::int FROM deliveries d JOIN orders o ON o.id = d.order_id
          WHERE o.seller_id = p_viewer_id AND d.agent_id = u.id AND d.status IN ('ASSIGNED', 'COLLECTED', 'ON_THE_WAY'))
  FROM shop_agents a
  JOIN users u ON u.id = a.user_id
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE a.seller_id = p_viewer_id AND a.status <> 'REMOVED'
  ORDER BY CASE a.status WHEN 'ACTIVE' THEN 0 WHEN 'INVITED' THEN 1 ELSE 2 END, a.invited_at DESC, u.id;
END $$;
-- @end-function

-- @function deliveries/fn_invite_shop_agent.sql
-- POST /me/shop/agents (BR-SH-17, design §9.1; P-3): a seller adds a delivery agent by username. The
-- person is invited (AGENT_INVITED, an Activity row and a push) and accepts or declines. Up to
-- p_max_agents invited or active per shop (JA409 AGENTS_FULL). Refusals: JA403 NOT_A_SELLER /
-- SELLER_SUSPENDED; JA404 USER_NOT_FOUND (none, not active, a block); JA400 AGENT_IS_YOU; JA409
-- ALREADY_AGENT (invited or active already). Someone who declined or was removed can be asked again.
CREATE OR REPLACE FUNCTION fn_invite_shop_agent(p_viewer_id uuid, p_username text, p_max_agents int DEFAULT 20)
RETURNS TABLE (user_id uuid, status agent_status, notification_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_user  uuid;
  v_state agent_status;
  v_note  uuid;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_selling(p_viewer_id, true);
  PERFORM 1 FROM sellers s WHERE s.user_id = p_viewer_id FOR UPDATE;

  SELECT u.id INTO v_user FROM users u
  WHERE u.username = btrim(p_username)::citext AND u.status = 'ACTIVE'
    AND NOT fn__is_blocked_either_way(p_viewer_id, u.id);
  IF v_user IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'USER_NOT_FOUND';
  ELSIF v_user = p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'AGENT_IS_YOU';
  END IF;

  SELECT a.status INTO v_state FROM shop_agents a WHERE a.seller_id = p_viewer_id AND a.user_id = v_user;
  IF v_state IN ('INVITED', 'ACTIVE') THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'ALREADY_AGENT';
  END IF;
  IF (SELECT count(*) FROM shop_agents a WHERE a.seller_id = p_viewer_id AND a.status IN ('INVITED', 'ACTIVE')) >= p_max_agents THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'AGENTS_FULL';
  END IF;

  INSERT INTO shop_agents AS a (seller_id, user_id) VALUES (p_viewer_id, v_user)
  ON CONFLICT (seller_id, user_id) DO UPDATE SET status = 'INVITED', invited_at = now(), answered_at = NULL;
  v_note := fn__notify_order(v_user, p_viewer_id, 'AGENT_INVITED', NULL);

  RETURN QUERY SELECT v_user, 'INVITED'::agent_status, v_note;
END $$;
-- @end-function

-- @function deliveries/fn_remove_shop_agent.sql
-- DELETE /me/shop/agents/:userId (BR-SH-17, design §9.1): the seller removes an agent (or withdraws an
-- invitation). Their open deliveries for this shop come back: one only assigned goes back to
-- UNASSIGNED; one already collected or on the way becomes the seller's own, so the parcel always
-- has someone answerable for it. Not an agent of this shop: JA404 AGENT_NOT_FOUND. Returns the
-- orders whose delivery changed, for delivery.updated.
CREATE OR REPLACE FUNCTION fn_remove_shop_agent(p_viewer_id uuid, p_user_id uuid)
RETURNS TABLE (order_id uuid, delivery_status delivery_status, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_order uuid;
  v_state delivery_status;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_selling(p_viewer_id, false);
  UPDATE shop_agents a SET status = 'REMOVED', answered_at = COALESCE(a.answered_at, now())
  WHERE a.seller_id = p_viewer_id AND a.user_id = p_user_id AND a.status IN ('INVITED', 'ACTIVE');
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'AGENT_NOT_FOUND';
  END IF;

  FOR v_order, v_state IN
    SELECT d.order_id, d.status FROM deliveries d JOIN orders o ON o.id = d.order_id
    WHERE o.seller_id = p_viewer_id AND d.agent_id = p_user_id
      AND d.status IN ('ASSIGNED', 'COLLECTED', 'ON_THE_WAY')
    ORDER BY d.order_id
  LOOP
    PERFORM fn__lock_order(v_order);
    UPDATE deliveries d SET agent_id = CASE WHEN v_state = 'ASSIGNED' THEN NULL ELSE p_viewer_id END,
                            status = CASE WHEN v_state = 'ASSIGNED' THEN 'UNASSIGNED' ELSE d.status END,
                            assigned_at = CASE WHEN v_state = 'ASSIGNED' THEN NULL ELSE d.assigned_at END
    WHERE d.order_id = v_order;
    RETURN QUERY
    SELECT v_order, d.status,
           fn__order_event(v_order, 'DELIVERY', CASE WHEN v_state = 'ASSIGNED' THEN 'UNASSIGNED' ELSE 'REASSIGNED' END,
                           'SELLER', p_viewer_id, NULL, jsonb_build_object('removedAgentId', p_user_id))
    FROM deliveries d WHERE d.order_id = v_order;
  END LOOP;
END $$;
-- @end-function

-- @function deliveries/fn_seller_mark_sent.sql
-- POST /orders/:id/mark-sent (design §9.1): a seller who delivers without using the app marks a paid
-- delivery order sent. The seller becomes the delivery's agent, the delivery COLLECTED and the order
-- SENT; there is no live location, and the buyer's handover code still closes it. The buyer is told
-- (ORDER_SENT). Not this seller's: JA404 ORDER_NOT_FOUND; not PAID, a pick-up order, or the parcel
-- already with an agent: JA409 INVALID_STATE.
CREATE OR REPLACE FUNCTION fn_seller_mark_sent(p_viewer_id uuid, p_order_id uuid)
RETURNS TABLE (order_id uuid, delivery_status delivery_status, order_status order_status, buyer_id uuid,
               notification_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o     orders%ROWTYPE;
  d     deliveries%ROWTYPE;
  v_seq bigint;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_selling(p_viewer_id, false);
  o := fn__lock_order(p_order_id);
  IF o.seller_id IS DISTINCT FROM p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  END IF;
  SELECT x.* INTO d FROM deliveries x WHERE x.order_id = o.id FOR UPDATE;
  IF NOT FOUND OR o.status <> 'PAID' OR d.status NOT IN ('UNASSIGNED', 'ASSIGNED') THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;
  UPDATE deliveries x SET agent_id = p_viewer_id, status = 'COLLECTED', assigned_at = COALESCE(x.assigned_at, now()),
                          collected_at = now(), updated_at = now()
  WHERE x.order_id = o.id;
  UPDATE orders x SET status = 'SENT', sent_at = now() WHERE x.id = o.id;
  PERFORM fn__order_event(o.id, 'DELIVERY', 'COLLECTED', 'SELLER', p_viewer_id, NULL, jsonb_build_object('markedSent', true));
  v_seq := fn__order_event(o.id, 'ORDER', 'SENT', 'SELLER', p_viewer_id);
  RETURN QUERY SELECT o.id, 'COLLECTED'::delivery_status, 'SENT'::order_status, o.buyer_id,
                      fn__notify_order(o.buyer_id, p_viewer_id, 'ORDER_SENT', o.id), v_seq;
END $$;
-- @end-function

-- @function deliveries/fn_seller_unlock_handover.sql
-- POST /orders/:id/handover/unlock (BR-SH-18, design §9.4): after five wrong codes, the seller lets the
-- handover be tried again (the count starts over). Not this seller's: JA404 ORDER_NOT_FOUND; not
-- locked: JA409 INVALID_STATE.
CREATE OR REPLACE FUNCTION fn_seller_unlock_handover(p_viewer_id uuid, p_order_id uuid)
RETURNS TABLE (order_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o orders%ROWTYPE;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  o := fn__lock_order(p_order_id);
  IF o.seller_id IS DISTINCT FROM p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  ELSIF NOT 'HANDOVER_LOCKED' = ANY (o.flags) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;
  UPDATE orders x SET flags = array_remove(x.flags, 'HANDOVER_LOCKED'), handover_tries = 0 WHERE x.id = o.id;
  RETURN QUERY SELECT o.id, fn__order_event(o.id, 'DELIVERY', 'HANDOVER_UNLOCKED', 'SELLER', p_viewer_id);
END $$;
-- @end-function

-- @function maintenance/fn_maint_auto_complete_orders.sql
-- Hourly (job orders.auto-complete; design §7.4, P-7, Q-K3): orders DELIVERED more than p_days ago
-- with no problem raised are COMPLETED and the seller told (ORDER_COMPLETED). Nothing is paid out
-- (D-23). At most p_batch per run; returns each order for order.updated.
CREATE OR REPLACE FUNCTION fn_maint_auto_complete_orders(p_days int DEFAULT 3, p_batch int DEFAULT 200)
RETURNS TABLE (order_id uuid, buyer_id uuid, seller_id uuid, notification_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_id uuid;
  o    orders%ROWTYPE;
BEGIN
  FOR v_id IN
    SELECT x.id FROM orders x
    WHERE x.status = 'DELIVERED' AND x.delivered_at < now() - make_interval(days => GREATEST(p_days, 0))
    ORDER BY x.delivered_at LIMIT GREATEST(p_batch, 1)
  LOOP
    o := fn__lock_order(v_id);
    CONTINUE WHEN o.status <> 'DELIVERED';
    UPDATE orders x SET status = 'COMPLETED', completed_at = now() WHERE x.id = o.id;
    RETURN QUERY SELECT o.id, o.buyer_id, o.seller_id,
                        fn__notify_order(o.seller_id, o.buyer_id, 'ORDER_COMPLETED', o.id),
                        fn__order_event(o.id, 'ORDER', 'COMPLETED', 'SYSTEM', NULL);
  END LOOP;
END $$;
-- @end-function

-- @function maintenance/fn_maint_purge_delivery_locations.sql
-- Daily (job delivery.locations-purge; BR-SH-19, design §9.3; security doc SP-15): an agent's
-- positions are deleted p_days after their delivery ended (DELIVERED or FAILED), and at once for an
-- order cancelled. Kept longer only while the order has a problem raised, so an admin can look.
CREATE OR REPLACE FUNCTION fn_maint_purge_delivery_locations(p_days int DEFAULT 7)
RETURNS TABLE (deleted int)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_n int;
BEGIN
  DELETE FROM delivery_locations l USING deliveries d, orders o
  WHERE d.order_id = l.order_id AND o.id = d.order_id AND o.status <> 'PROBLEM_RAISED'
    AND (o.status = 'CANCELLED'
         OR (d.status IN ('DELIVERED', 'FAILED')
             AND COALESCE(d.delivered_at, d.failed_at) < now() - make_interval(days => GREATEST(p_days, 0))));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN QUERY SELECT v_n;
END $$;
-- @end-function

-- @function orders/fn__cancel_unpaid.sql
-- Cancels an order nobody has paid yet (design §5.4; BR-SH-09): the stock it held is released, the
-- bill is cancelled and any attempt still open is EXPIRED — a success that still arrives for it is
-- applied late (fn__settle_success), never lost. The caller has locked the order (fn__lock_order)
-- and checked it is AWAITING_PAYMENT. Returns the event's seq.
CREATE OR REPLACE FUNCTION fn__cancel_unpaid(p_order_id uuid, p_actor order_actor, p_actor_id uuid, p_reason text)
RETURNS bigint
LANGUAGE plpgsql VOLATILE
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE product_options o SET reserved = o.reserved - i.quantity
  FROM (SELECT x.product_option_id, x.quantity FROM order_items x
        WHERE x.order_id = p_order_id AND x.product_option_id IS NOT NULL
        ORDER BY x.product_option_id) i
  WHERE o.id = i.product_option_id;

  UPDATE orders x SET status = 'CANCELLED', cancelled_at = now(), cancelled_by = p_actor, cancel_reason = p_reason
  WHERE x.id = p_order_id;
  UPDATE payment_bills b SET status = 'CANCELLED' WHERE b.order_id = p_order_id AND b.status <> 'PAID';
  UPDATE payment_attempts a SET status = 'EXPIRED'
  WHERE a.order_id = p_order_id AND a.status IN ('CREATED', 'SENT', 'PENDING_CONFIRMATION');

  RETURN fn__order_event(p_order_id, 'ORDER', 'CANCELLED', p_actor, p_actor_id, NULL,
                         jsonb_build_object('reason', p_reason));
END $$;
-- @end-function

-- @function orders/fn__cart_lines.sql
-- A buyer's cart lines, for one shop or all (design §4.1; BR-SH-07): the current price and how many
-- they can still take, and what changed since the line was added — nothing is changed silently.
-- Flags: NOT_ON_SALE (paused, hidden, deleted, option removed, shop suspended, a block),
-- OUT_OF_STOCK, NOT_ENOUGH_STOCK (fewer left than wanted), PRICE_CHANGED (the price is not the one
-- the buyer last saw; setting the quantity again accepts it). Stock the buyer's own unpaid order
-- holds counts as theirs, so going back to the cart while paying does not flag their own hold.
CREATE OR REPLACE FUNCTION fn__cart_lines(p_viewer_id uuid, p_seller_id uuid)
RETURNS TABLE (
  seller_id uuid, product_option_id uuid, product_id uuid, name varchar, option_label varchar,
  cover jsonb, price_tzs bigint, added_price_tzs bigint, quantity int, stock_left int,
  pickup_allowed boolean, flags text[], added_at timestamptz)
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  SELECT p.seller_id, o.id, p.id, p.name, o.label, fn__product_cover(p.id), p.price_tzs,
         c.added_price_tzs, c.quantity::int, l.n, p.pickup_allowed,
         array_remove(ARRAY[
           CASE WHEN o.removed_at IS NOT NULL OR NOT fn__product_on_sale(p_viewer_id, p.id) THEN 'NOT_ON_SALE' END,
           CASE WHEN l.n <= 0 THEN 'OUT_OF_STOCK' END,
           CASE WHEN l.n > 0 AND l.n < c.quantity THEN 'NOT_ENOUGH_STOCK' END,
           CASE WHEN p.price_tzs <> c.added_price_tzs THEN 'PRICE_CHANGED' END], NULL),
         c.added_at
  FROM cart_items c
  JOIN product_options o ON o.id = c.product_option_id
  JOIN products p ON p.id = o.product_id
  CROSS JOIN LATERAL (
    SELECT o.stock - o.reserved + COALESCE((
             SELECT sum(i.quantity)::int FROM order_items i JOIN orders d ON d.id = i.order_id
             WHERE i.product_option_id = o.id AND d.buyer_id = p_viewer_id AND d.status = 'AWAITING_PAYMENT'), 0) AS n
  ) l
  WHERE c.user_id = p_viewer_id AND (p_seller_id IS NULL OR p.seller_id = p_seller_id)
$$;
-- @end-function

-- @function orders/fn__lock_order.sql
-- Locks an order for a change, in the one order every payment procedure uses (security doc SP-06):
-- the bill first, then the order. Unknown: JA404 ORDER_NOT_FOUND. The caller then checks who may act.
CREATE OR REPLACE FUNCTION fn__lock_order(p_order_id uuid)
RETURNS orders
LANGUAGE plpgsql VOLATILE
SET search_path = public, pg_temp
AS $$
DECLARE
  o orders%ROWTYPE;
BEGIN
  PERFORM 1 FROM payment_bills b WHERE b.order_id = p_order_id FOR UPDATE;
  SELECT x.* INTO o FROM orders x WHERE x.id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  END IF;
  RETURN o;
END $$;
-- @end-function

-- @function orders/fn__notify_order.sql
-- One Activity row about an order (design §12; BR-SH-10). Returns its id for the API to queue the
-- push, or null when either person's account is gone (the order outlives an erased account).
CREATE OR REPLACE FUNCTION fn__notify_order(
  p_recipient_id uuid,
  p_actor_id     uuid,
  p_type         notification_type,
  p_order_id     uuid)
RETURNS uuid
LANGUAGE plpgsql VOLATILE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF p_recipient_id IS NULL OR p_actor_id IS NULL THEN
    RETURN NULL;
  END IF;
  INSERT INTO notifications (recipient_id, actor_id, type, order_id)
  VALUES (p_recipient_id, p_actor_id, p_type, p_order_id)
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;
-- @end-function

-- @function orders/fn__order_event.sql
-- Appends one row to an order's timeline (design §6, §7.3) and returns its id, the `seq` the API
-- sends with order.updated / payment.updated / delivery.updated and the app catches up from
-- (GET /orders/:id/events?after=). Every procedure that moves an order, its payment or its delivery
-- calls it in the same transaction.
CREATE OR REPLACE FUNCTION fn__order_event(
  p_order_id uuid,
  p_kind     order_event_kind,
  p_status   text,
  p_actor    order_actor,
  p_actor_id uuid,
  p_note     text  DEFAULT NULL,
  p_data     jsonb DEFAULT NULL)
RETURNS bigint
LANGUAGE sql VOLATILE
SET search_path = public, pg_temp
AS $$
  INSERT INTO order_events (order_id, kind, status, actor, actor_id, note, data)
  VALUES (p_order_id, p_kind, p_status, p_actor, p_actor_id, NULLIF(btrim(p_note), ''),
          NULLIF(jsonb_strip_nulls(p_data), '{}'::jsonb))
  RETURNING id
$$;
-- @end-function

-- @function orders/fn__person_json.sql
-- A person as an order shows them (design §13): id, username, display name and small avatar; null for
-- an erased account.
CREATE OR REPLACE FUNCTION fn__person_json(p_user_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object('id', u.id, 'username', u.username, 'displayName', u.display_name,
                            'avatarKey', av.object_key)
  FROM users u
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  WHERE u.id = p_user_id
$$;
-- @end-function

-- @function orders/fn_cancel_unpaid_order.sql
-- POST /orders/:id/cancel (design §5.4, App Flow §16.8 step 6): the buyer cancels an order they have
-- not paid; its stock is released at once (fn__cancel_unpaid). Not theirs: JA404 ORDER_NOT_FOUND;
-- paid or already cancelled: JA409 ORDER_NOT_AWAITING_PAYMENT.
CREATE OR REPLACE FUNCTION fn_cancel_unpaid_order(p_viewer_id uuid, p_order_id uuid)
RETURNS TABLE (order_id uuid, status order_status, buyer_id uuid, seller_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o     orders%ROWTYPE;
  v_seq bigint;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  o := fn__lock_order(p_order_id);
  IF o.buyer_id IS DISTINCT FROM p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  ELSIF o.status <> 'AWAITING_PAYMENT' THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'ORDER_NOT_AWAITING_PAYMENT';
  END IF;
  v_seq := fn__cancel_unpaid(o.id, 'BUYER', p_viewer_id, 'BUYER_CANCELLED');
  RETURN QUERY SELECT o.id, 'CANCELLED'::order_status, o.buyer_id, o.seller_id, v_seq;
END $$;
-- @end-function

-- @function orders/fn_clear_cart_shop.sql
-- DELETE /cart?sellerId= (design §4.2): empties one shop's group from the buyer's cart.
CREATE OR REPLACE FUNCTION fn_clear_cart_shop(p_viewer_id uuid, p_seller_id uuid)
RETURNS TABLE (removed int)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_n int;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  DELETE FROM cart_items c USING product_options o, products p
  WHERE c.user_id = p_viewer_id AND o.id = c.product_option_id AND p.id = o.product_id
    AND p.seller_id = p_seller_id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN QUERY SELECT v_n;
END $$;
-- @end-function

-- @function orders/fn_confirm_received.sql
-- POST /orders/:id/received (BR-SH-11, design §6.1; P-7): the buyer confirms a delivered order; it is
-- COMPLETED and the seller told (ORDER_COMPLETED). Nothing is paid out (D-23). Not theirs: JA404
-- ORDER_NOT_FOUND; not DELIVERED: JA409 INVALID_STATE.
CREATE OR REPLACE FUNCTION fn_confirm_received(p_viewer_id uuid, p_order_id uuid)
RETURNS TABLE (order_id uuid, order_status order_status, seller_id uuid, notification_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o orders%ROWTYPE;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  o := fn__lock_order(p_order_id);
  IF o.buyer_id IS DISTINCT FROM p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  ELSIF o.status <> 'DELIVERED' THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;
  UPDATE orders x SET status = 'COMPLETED', completed_at = now() WHERE x.id = o.id;
  RETURN QUERY SELECT o.id, 'COMPLETED'::order_status, o.seller_id,
                      fn__notify_order(o.seller_id, p_viewer_id, 'ORDER_COMPLETED', o.id),
                      fn__order_event(o.id, 'ORDER', 'COMPLETED', 'BUYER', p_viewer_id);
END $$;
-- @end-function

-- @function orders/fn_get_cart.sql
-- GET /cart (BR-SH-07, design §4.1, App Flow §16.8 step 3): the buyer's cart grouped by shop, the
-- shop most recently added to first. Each group: the shop, its one delivery fee per order, whether
-- pick-up is possible (the shop offers it and every product allows it), the lines with their flags
-- (fn__cart_lines), the items total at current prices (lines off sale or out of stock left out),
-- and can_checkout — no line flagged and the shop can take payments (a Lipa code, not suspended).
CREATE OR REPLACE FUNCTION fn_get_cart(p_viewer_id uuid)
RETURNS TABLE (
  seller_id uuid, shop_name varchar, shop_username citext, shop_avatar_key text,
  delivery_fee_tzs bigint, pickup_available boolean, lines jsonb, items_tzs bigint,
  line_count int, can_checkout boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  RETURN QUERY
  SELECT g.seller_id, s.shop_name, u.username, av.object_key, s.delivery_fee_tzs,
         s.offers_pickup AND g.all_pickup, g.lines, g.items, g.n,
         NOT g.any_flag AND s.lipa_code IS NOT NULL AND s.suspended_at IS NULL
  FROM (
    SELECT l.seller_id,
           jsonb_agg(jsonb_build_object(
             'optionId', l.product_option_id, 'productId', l.product_id, 'name', l.name,
             'optionLabel', l.option_label, 'cover', l.cover, 'priceTzs', l.price_tzs,
             'addedPriceTzs', l.added_price_tzs, 'quantity', l.quantity, 'stockLeft', GREATEST(l.stock_left, 0),
             'flags', to_jsonb(l.flags)) ORDER BY l.added_at, l.product_option_id) AS lines,
           COALESCE(sum(l.price_tzs * l.quantity) FILTER (
             WHERE NOT l.flags && ARRAY['NOT_ON_SALE', 'OUT_OF_STOCK']), 0)::bigint AS items,
           count(*)::int AS n,
           bool_and(l.pickup_allowed) AS all_pickup,
           bool_or(cardinality(l.flags) > 0) AS any_flag,
           max(l.added_at) AS last_added
    FROM fn__cart_lines(p_viewer_id, NULL) l
    GROUP BY l.seller_id
  ) g
  JOIN sellers s ON s.user_id = g.seller_id
  JOIN users u ON u.id = g.seller_id
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  ORDER BY g.last_added DESC, g.seller_id;
END $$;
-- @end-function

-- @function orders/fn_get_handover_code.sql
-- GET /orders/:id/handover-code (BR-SH-18, design §9.4): the buyer's handover code, as the sealed copy
-- the API made at payment; the API opens it and shows the 4 digits. Only the buyer, only until the
-- order is delivered or cancelled (the copy is erased then): JA404 HANDOVER_CODE_NOT_AVAILABLE.
-- locked: five wrong codes were typed and the seller has not unlocked it yet.
CREATE OR REPLACE FUNCTION fn_get_handover_code(p_viewer_id uuid, p_order_id uuid)
RETURNS TABLE (order_id uuid, sealed bytea, locked boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  IF NOT EXISTS (SELECT 1 FROM orders o WHERE o.id = p_order_id AND o.buyer_id = p_viewer_id
                   AND o.handover_sealed IS NOT NULL
                   AND o.status IN ('PAID', 'READY_FOR_PICKUP', 'SENT', 'PROBLEM_RAISED')) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'HANDOVER_CODE_NOT_AVAILABLE';
  END IF;
  RETURN QUERY SELECT o.id, o.handover_sealed, 'HANDOVER_LOCKED' = ANY (o.flags) FROM orders o WHERE o.id = p_order_id;
END $$;
-- @end-function

-- @function orders/fn_get_order_events.sql
-- GET /orders/:id/events?after=<seq> (design §7.3): an order's timeline after the seq the app last
-- saw, oldest first, at most p_limit (1–200) — how the app catches up after a reconnect. The buyer
-- and seller see every event; the agent only order and delivery events. An admin's note is not shown
-- (the portal has it). Anyone else: JA404 ORDER_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn_get_order_events(p_viewer_id uuid, p_order_id uuid, p_after bigint DEFAULT 0, p_limit int DEFAULT 100)
RETURNS TABLE (seq bigint, kind order_event_kind, status varchar, actor order_actor, note varchar, data jsonb, at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_agent boolean;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  SELECT o.buyer_id IS DISTINCT FROM p_viewer_id AND o.seller_id IS DISTINCT FROM p_viewer_id
  INTO v_agent
  FROM orders o LEFT JOIN deliveries d ON d.order_id = o.id
  WHERE o.id = p_order_id
    AND (o.buyer_id = p_viewer_id OR o.seller_id = p_viewer_id OR d.agent_id = p_viewer_id);
  IF v_agent IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  END IF;

  RETURN QUERY
  SELECT e.id, e.kind, e.status, e.actor, CASE WHEN e.actor = 'ADMIN' THEN NULL ELSE e.note END, e.data, e.at
  FROM order_events e
  WHERE e.order_id = p_order_id AND e.id > COALESCE(p_after, 0)
    AND (NOT v_agent OR e.kind <> 'PAYMENT')
  ORDER BY e.id
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 100), 1), 200);
END $$;
-- @end-function

-- @function orders/fn_get_order.sql
-- GET /orders/:id (BR-SH-10/11, design §13, App Flow §16.8 step 6, §16.9 step 3): an order for the
-- people in it, each seeing their part (security doc SP-08): the buyer, the seller, and the agent
-- assigned to deliver it while assigned (my_role BUYER, SELLER or AGENT). Everyone else: JA404
-- ORDER_NOT_FOUND. The bill (state, reference, QR) is the buyer's; handover_available says the buyer
-- can read their code (fn_get_handover_code). last_seq is the newest event, for catching up.
CREATE OR REPLACE FUNCTION fn_get_order(p_viewer_id uuid, p_order_id uuid)
RETURNS TABLE (
  order_id uuid, number bigint, my_role text, status order_status, fulfilment fulfilment, flags order_flag[],
  items_tzs bigint, delivery_tzs bigint, total_tzs bigint, address jsonb, phone varchar, note varchar,
  payment_due_at timestamptz, paid_at timestamptz, ready_at timestamptz, sent_at timestamptz,
  delivered_at timestamptz, completed_at timestamptz, cancelled_at timestamptz, cancelled_by order_actor,
  cancel_reason varchar, problem_at timestamptz, problem_details varchar, refunded_at timestamptz,
  created_at timestamptz, items jsonb, shop jsonb, buyer jsonb, delivery jsonb, bill jsonb,
  handover_available boolean, last_seq bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_role text;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  SELECT CASE WHEN o.buyer_id = p_viewer_id THEN 'BUYER'
              WHEN o.seller_id = p_viewer_id THEN 'SELLER'
              WHEN d.agent_id = p_viewer_id AND d.status IN ('ASSIGNED', 'COLLECTED', 'ON_THE_WAY', 'DELIVERED', 'FAILED') THEN 'AGENT'
         END
  INTO v_role
  FROM orders o LEFT JOIN deliveries d ON d.order_id = o.id
  WHERE o.id = p_order_id;
  IF v_role IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  END IF;

  RETURN QUERY
  SELECT o.id, o.number, v_role, o.status, o.fulfilment, o.flags, o.items_tzs, o.delivery_tzs, o.total_tzs,
         o.address, o.phone, o.note, o.payment_due_at, o.paid_at, o.ready_at, o.sent_at, o.delivered_at,
         o.completed_at, o.cancelled_at, o.cancelled_by, o.cancel_reason, o.problem_at, o.problem_details,
         o.refunded_at, o.created_at,
         (SELECT COALESCE(jsonb_agg(jsonb_build_object('productId', i.product_id, 'optionId', i.product_option_id,
                   'name', i.name, 'optionLabel', i.option_label, 'cover', i.cover, 'priceTzs', i.price_tzs,
                   'quantity', i.quantity) ORDER BY i.position), '[]'::jsonb)
          FROM order_items i WHERE i.order_id = o.id),
         CASE WHEN s.user_id IS NOT NULL THEN
           jsonb_build_object('sellerId', s.user_id, 'shopName', s.shop_name, 'region', s.region,
                              'username', su.username, 'avatarKey', sav.object_key)
         END,
         fn__person_json(o.buyer_id),
         CASE WHEN d.order_id IS NOT NULL THEN jsonb_build_object(
           'status', d.status, 'assignedAt', d.assigned_at, 'collectedAt', d.collected_at,
           'startedAt', d.started_at, 'deliveredAt', d.delivered_at, 'failedAt', d.failed_at,
           'failReason', d.fail_reason, 'agentIsSeller', d.agent_id = o.seller_id,
           'agent', fn__person_json(d.agent_id)) END,
         CASE WHEN v_role = 'BUYER' THEN jsonb_build_object(
           'status', b.status, 'reference', b.reference, 'qrPayload', b.qr_payload, 'amountTzs', b.amount_tzs) END,
         v_role = 'BUYER' AND o.handover_sealed IS NOT NULL,
         (SELECT max(e.id) FROM order_events e WHERE e.order_id = o.id)
  FROM orders o
  LEFT JOIN sellers s ON s.user_id = o.seller_id
  LEFT JOIN users su ON su.id = o.seller_id
  LEFT JOIN media_variants sav ON sav.media_id = su.avatar_media_id AND sav.variant = 'AVATAR_S'
  LEFT JOIN deliveries d ON d.order_id = o.id
  LEFT JOIN payment_bills b ON b.order_id = o.id
  WHERE o.id = p_order_id;
END $$;
-- @end-function

-- @function orders/fn_get_orders.sql
-- GET /orders?role=buyer|seller&status= (BR-SH-10/11, App Flow §16.8 step 6 My orders, §16.9 step 3
-- My shop → Orders): the viewer's orders as buyer, or their shop's as seller (JA403 NOT_A_SELLER
-- otherwise), newest first, keyset paging, optionally only some states. Each with its total, how many
-- items, the first item, the other side (the shop for a buyer, the buyer for a seller) and the
-- delivery's state. p_role other than BUYER or SELLER: JA400 VALIDATION_FAILED.
CREATE OR REPLACE FUNCTION fn_get_orders(
  p_viewer_id   uuid,
  p_role        text,
  p_statuses    order_status[] DEFAULT NULL,
  p_cursor_time timestamptz    DEFAULT NULL,
  p_cursor_id   uuid           DEFAULT NULL,
  p_limit       int            DEFAULT 20)
RETURNS TABLE (
  order_id uuid, number bigint, status order_status, fulfilment fulfilment, flags order_flag[],
  total_tzs bigint, item_count int, first_item jsonb, shop jsonb, buyer jsonb,
  delivery_status delivery_status, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c record := fn__cursor(p_cursor_time, p_cursor_id, p_limit);
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  IF p_role NOT IN ('BUYER', 'SELLER') OR p_role IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'VALIDATION_FAILED';
  ELSIF p_role = 'SELLER' THEN
    PERFORM fn__assert_selling(p_viewer_id, false);
  END IF;

  RETURN QUERY
  SELECT o.id, o.number, o.status, o.fulfilment, o.flags, o.total_tzs,
         (SELECT count(*)::int FROM order_items i WHERE i.order_id = o.id),
         (SELECT jsonb_build_object('name', i.name, 'optionLabel', i.option_label, 'cover', i.cover, 'quantity', i.quantity)
          FROM order_items i WHERE i.order_id = o.id ORDER BY i.position LIMIT 1),
         CASE WHEN s.user_id IS NOT NULL THEN jsonb_build_object('sellerId', s.user_id, 'shopName', s.shop_name) END,
         CASE WHEN p_role = 'SELLER' THEN fn__person_json(o.buyer_id) END,
         d.status, o.created_at
  FROM orders o
  LEFT JOIN sellers s ON s.user_id = o.seller_id
  LEFT JOIN deliveries d ON d.order_id = o.id
  WHERE CASE WHEN p_role = 'BUYER' THEN o.buyer_id = p_viewer_id ELSE o.seller_id = p_viewer_id END
    AND (p_statuses IS NULL OR o.status = ANY (p_statuses))
    AND (o.created_at, o.id) < (c.cursor_time, c.cursor_id)
  ORDER BY o.created_at DESC, o.id DESC
  LIMIT c.page_limit;
END $$;
-- @end-function

-- @function orders/fn_place_order.sql
-- POST /checkout (BR-SH-07/08, design §5.2, App Flow §16.8 step 4): one shop's cart lines become one
-- order (P-1) with a bill to pay the shop's Lipa account (D-23). Prices, the delivery fee and the
-- total come from the database, never the app (security doc SP-06). In one transaction:
--   1. the shop must be selling and able to take payments: JA404 SHOP_NOT_FOUND (none, not active,
--      a block), JA409 SHOP_SUSPENDED, JA409 SHOP_CANNOT_TAKE_PAYMENT (no Lipa code); never your own
--      (JA400 OWN_SHOP);
--   2. JA400 CHECKOUT_INVALID: phone not +255 and 9 digits, note over 300, a delivery without an
--      address text of 5–300 (region ≤ 40, landmark ≤ 200, lat / lng in range when given);
--      JA400 PICKUP_NOT_AVAILABLE when the shop or a product does not allow pick-up;
--   3. an earlier unpaid order of the same shop is cancelled first (REPLACED) unless a payment for it
--      is in progress (JA409 PAYMENT_IN_PROGRESS);
--   4. the cart lines (locked): none → JA409 CART_EMPTY; any flag (fn__cart_lines) → JA409
--      CART_CHANGED, so the app shows the change first;
--   5. the stock is reserved (product_options.reserved), the order written AWAITING_PAYMENT with
--      payment_due_at = now + p_payment_minutes (P-6), its items frozen (name, option, cover, price),
--      an event, and the bill PENDING with reference KDL-<number>, the total and the seller's Lipa
--      code, expiring 10 minutes after the order's deadline.
-- After commit the API asks the gateway for the bill (G1). The cart lines stay until the order is
-- paid (BR-SH-09). Idempotency-Key: a repeat returns the first order (replayed = true).
CREATE OR REPLACE FUNCTION fn_place_order(
  p_viewer_id       uuid,
  p_seller_id       uuid,
  p_fulfilment      fulfilment,
  p_address         jsonb,
  p_phone           text,
  p_note            text,
  p_idempotency_key text,
  p_request_hash    text,
  p_payment_minutes int DEFAULT 30)
RETURNS TABLE (order_id uuid, number bigint, bill_id uuid, replayed boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c_route  constant text := 'POST /checkout';
  v_replay jsonb;
  s        sellers%ROWTYPE;
  v_prev   uuid;
  v_note   text := NULLIF(btrim(p_note), '');
  v_addr   jsonb;
  v_lines  int;
  v_done   int;
  v_items  bigint;
  v_fee    bigint;
  v_order  uuid;
  v_number bigint;
  v_due    timestamptz := now() + make_interval(mins => GREATEST(COALESCE(p_payment_minutes, 30), 1));
  v_bill   uuid;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  IF p_idempotency_key IS NOT NULL THEN
    v_replay := fn__claim_idempotency_key(p_viewer_id, p_idempotency_key, c_route, p_request_hash);
    IF v_replay IS NOT NULL THEN
      RETURN QUERY SELECT o.id, o.number, b.id, true
                   FROM orders o JOIN payment_bills b ON b.order_id = o.id
                   WHERE o.id = (v_replay->>'orderId')::uuid;
      RETURN;
    END IF;
  END IF;

  -- 1. The shop.
  IF p_seller_id = p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'OWN_SHOP';
  END IF;
  SELECT x.* INTO s FROM sellers x JOIN users u ON u.id = x.user_id AND u.status = 'ACTIVE'
  WHERE x.user_id = p_seller_id AND NOT fn__is_blocked_either_way(p_viewer_id, x.user_id)
  FOR SHARE OF x;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'SHOP_NOT_FOUND';
  ELSIF s.suspended_at IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'SHOP_SUSPENDED';
  ELSIF s.lipa_code IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'SHOP_CANNOT_TAKE_PAYMENT';
  END IF;

  -- 2. What the buyer typed.
  IF p_fulfilment = 'DELIVERY' THEN
    IF jsonb_typeof(p_address) IS DISTINCT FROM 'object'
       OR length(btrim(COALESCE(p_address->>'text', ''))) NOT BETWEEN 5 AND 300
       OR length(btrim(COALESCE(p_address->>'region', ''))) > 40
       OR length(btrim(COALESCE(p_address->>'landmark', ''))) > 200
       OR (p_address ? 'lat' AND jsonb_typeof(p_address->'lat') <> 'null'
           AND (jsonb_typeof(p_address->'lat') <> 'number' OR (p_address->>'lat')::numeric NOT BETWEEN -90 AND 90))
       OR (p_address ? 'lng' AND jsonb_typeof(p_address->'lng') <> 'null'
           AND (jsonb_typeof(p_address->'lng') <> 'number' OR (p_address->>'lng')::numeric NOT BETWEEN -180 AND 180))
       OR ((p_address->'lat') IS NULL OR jsonb_typeof(p_address->'lat') = 'null')
          <> ((p_address->'lng') IS NULL OR jsonb_typeof(p_address->'lng') = 'null') THEN
      RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'CHECKOUT_INVALID';
    END IF;
    v_addr := jsonb_strip_nulls(jsonb_build_object(
      'text', btrim(p_address->>'text'), 'region', NULLIF(btrim(p_address->>'region'), ''),
      'landmark', NULLIF(btrim(p_address->>'landmark'), ''),
      'lat', p_address->'lat', 'lng', p_address->'lng'));
  ELSIF p_fulfilment IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'CHECKOUT_INVALID';
  END IF;
  IF p_phone IS NULL OR p_phone !~ '^\+255[0-9]{9}$' OR length(v_note) > 300 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'CHECKOUT_INVALID';
  END IF;

  -- 3. An earlier unpaid order of this shop gives way, unless its payment is under way.
  FOR v_prev IN
    SELECT o.id FROM orders o
    WHERE o.buyer_id = p_viewer_id AND o.seller_id = p_seller_id AND o.status = 'AWAITING_PAYMENT'
  LOOP
    PERFORM fn__lock_order(v_prev);
    IF EXISTS (SELECT 1 FROM payment_attempts a
               WHERE a.order_id = v_prev AND a.channel <> 'QR'
                 AND a.status IN ('CREATED', 'SENT', 'PENDING_CONFIRMATION')
                 AND (a.expires_at IS NULL OR a.expires_at > now())) THEN
      RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'PAYMENT_IN_PROGRESS';
    END IF;
    PERFORM fn__cancel_unpaid(v_prev, 'BUYER', p_viewer_id, 'REPLACED');
  END LOOP;

  -- 4. The cart lines, locked with their options.
  PERFORM 1 FROM cart_items c
  JOIN product_options o ON o.id = c.product_option_id
  JOIN products p ON p.id = o.product_id
  WHERE c.user_id = p_viewer_id AND p.seller_id = p_seller_id
  ORDER BY o.id
  FOR UPDATE OF c, o;
  GET DIAGNOSTICS v_lines = ROW_COUNT;
  IF v_lines = 0 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'CART_EMPTY';
  END IF;
  IF EXISTS (SELECT 1 FROM fn__cart_lines(p_viewer_id, p_seller_id) l WHERE cardinality(l.flags) > 0) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'CART_CHANGED';
  END IF;
  IF p_fulfilment = 'PICKUP' AND (NOT s.offers_pickup OR EXISTS (
       SELECT 1 FROM fn__cart_lines(p_viewer_id, p_seller_id) l WHERE NOT l.pickup_allowed)) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'PICKUP_NOT_AVAILABLE';
  END IF;

  -- 5. Stock held, the order, its items, the bill.
  UPDATE product_options o SET reserved = o.reserved + c.quantity
  FROM cart_items c JOIN product_options x ON x.id = c.product_option_id JOIN products p ON p.id = x.product_id
  WHERE c.user_id = p_viewer_id AND p.seller_id = p_seller_id AND o.id = c.product_option_id
    AND o.stock - o.reserved >= c.quantity;
  GET DIAGNOSTICS v_done = ROW_COUNT;
  IF v_done <> v_lines THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'CART_CHANGED';
  END IF;

  SELECT sum(l.price_tzs * l.quantity)::bigint INTO v_items FROM fn__cart_lines(p_viewer_id, p_seller_id) l;
  v_fee := CASE WHEN p_fulfilment = 'DELIVERY' THEN s.delivery_fee_tzs ELSE 0 END;

  INSERT INTO orders (buyer_id, seller_id, fulfilment, items_tzs, delivery_tzs, total_tzs, address, phone, note, payment_due_at)
  VALUES (p_viewer_id, p_seller_id, p_fulfilment, v_items, v_fee, v_items + v_fee, v_addr, p_phone, v_note, v_due)
  RETURNING id, orders.number INTO v_order, v_number;

  INSERT INTO order_items (order_id, product_id, product_option_id, name, option_label, cover, price_tzs, quantity, position)
  SELECT v_order, l.product_id, l.product_option_id, l.name, l.option_label, l.cover, l.price_tzs, l.quantity,
         (row_number() OVER (ORDER BY l.added_at, l.product_option_id) - 1)::smallint
  FROM fn__cart_lines(p_viewer_id, p_seller_id) l;

  PERFORM fn__order_event(v_order, 'ORDER', 'AWAITING_PAYMENT', 'BUYER', p_viewer_id);

  INSERT INTO payment_bills (order_id, reference, amount_tzs, merchant_code, expires_at)
  VALUES (v_order, 'KDL-' || v_number, v_items + v_fee, s.lipa_code, v_due + INTERVAL '10 minutes')
  RETURNING id INTO v_bill;

  IF p_idempotency_key IS NOT NULL THEN
    UPDATE idempotency_keys k SET response_body = jsonb_build_object('orderId', v_order)
    WHERE k.user_id = p_viewer_id AND k.key = p_idempotency_key;
  END IF;

  RETURN QUERY SELECT v_order, v_number, v_bill, false;
END $$;
-- @end-function

-- @function orders/fn_raise_order_problem.sql
-- POST /orders/:id/problem (BR-SH-13, design §10): the buyer reports a problem with a paid order before
-- it completes (PAID, READY_FOR_PICKUP, SENT or DELIVERED), in 3–1000 characters (else JA400
-- PROBLEM_INVALID). The order is PROBLEM_RAISED; the seller (ORDER_PROBLEM) and the portal see it and
-- an admin decides (fn_admin_decide_order_problem). One problem per order (JA409
-- PROBLEM_ALREADY_RAISED). Not theirs: JA404 ORDER_NOT_FOUND; another state: JA409 INVALID_STATE.
CREATE OR REPLACE FUNCTION fn_raise_order_problem(p_viewer_id uuid, p_order_id uuid, p_details text)
RETURNS TABLE (order_id uuid, order_status order_status, seller_id uuid, notification_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o         orders%ROWTYPE;
  v_details text := btrim(p_details);
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  IF length(v_details) IS NULL OR length(v_details) NOT BETWEEN 3 AND 1000 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'PROBLEM_INVALID';
  END IF;
  o := fn__lock_order(p_order_id);
  IF o.buyer_id IS DISTINCT FROM p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  ELSIF o.problem_at IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'PROBLEM_ALREADY_RAISED';
  ELSIF o.status NOT IN ('PAID', 'READY_FOR_PICKUP', 'SENT', 'DELIVERED') THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;
  UPDATE orders x SET status = 'PROBLEM_RAISED', problem_at = now(), problem_details = v_details WHERE x.id = o.id;
  RETURN QUERY SELECT o.id, 'PROBLEM_RAISED'::order_status, o.seller_id,
                      fn__notify_order(o.seller_id, p_viewer_id, 'ORDER_PROBLEM', o.id),
                      fn__order_event(o.id, 'ORDER', 'PROBLEM_RAISED', 'BUYER', p_viewer_id, v_details,
                                      jsonb_build_object('from', o.status));
END $$;
-- @end-function

-- @function orders/fn_seller_cancel_paid_order.sql
-- POST /orders/:id/seller-cancel (BR-SH-11, design §10; D-23): the seller cancels a paid order they
-- cannot fulfil, with a reason the buyer reads (3–500 characters, else JA400 REASON_REQUIRED).
-- Kidili holds no money, so the order is CANCELLED with REFUND_OWED: the seller refunds the buyer
-- through Lipa and an admin records it (fn_admin_record_refund). Allowed while the parcel is still
-- the shop's: PAID, READY_FOR_PICKUP, or SENT after the agent couldn't deliver. An open delivery
-- ends FAILED; the handover code is erased. Stock is not changed — the seller corrects it in My
-- shop. The buyer is told (ORDER_CANCELLED). Not this seller's: JA404 ORDER_NOT_FOUND; otherwise
-- JA409 INVALID_STATE.
CREATE OR REPLACE FUNCTION fn_seller_cancel_paid_order(p_viewer_id uuid, p_order_id uuid, p_reason text)
RETURNS TABLE (order_id uuid, order_status order_status, flags order_flag[], buyer_id uuid, agent_id uuid,
               notification_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o        orders%ROWTYPE;
  d        deliveries%ROWTYPE;
  v_reason text := btrim(p_reason);
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  IF length(v_reason) IS NULL OR length(v_reason) NOT BETWEEN 3 AND 500 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'REASON_REQUIRED';
  END IF;
  o := fn__lock_order(p_order_id);
  IF o.seller_id IS DISTINCT FROM p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  END IF;
  SELECT x.* INTO d FROM deliveries x WHERE x.order_id = o.id FOR UPDATE;
  IF NOT (o.status IN ('PAID', 'READY_FOR_PICKUP') OR (o.status = 'SENT' AND d.status = 'FAILED')) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;

  UPDATE orders x SET status = 'CANCELLED', cancelled_at = now(), cancelled_by = 'SELLER', cancel_reason = v_reason,
                      handover_sealed = NULL,
                      flags = ARRAY(SELECT DISTINCT unnest(x.flags || 'REFUND_OWED'::order_flag) ORDER BY 1)
  WHERE x.id = o.id
  RETURNING x.flags INTO o.flags;
  UPDATE deliveries x SET status = 'FAILED', failed_at = COALESCE(x.failed_at, now()),
                          fail_reason = COALESCE(x.fail_reason, 'ORDER_CANCELLED'), updated_at = now()
  WHERE x.order_id = o.id AND x.status NOT IN ('DELIVERED', 'FAILED');

  RETURN QUERY SELECT o.id, 'CANCELLED'::order_status, o.flags, o.buyer_id, d.agent_id,
                      fn__notify_order(o.buyer_id, p_viewer_id, 'ORDER_CANCELLED', o.id),
                      fn__order_event(o.id, 'ORDER', 'CANCELLED', 'SELLER', p_viewer_id, v_reason,
                                      jsonb_build_object('refundOwedTzs', o.total_tzs));
END $$;
-- @end-function

-- @function orders/fn_seller_mark_ready.sql
-- POST /orders/:id/ready (BR-SH-11, design §6.1): the seller has a paid pick-up order ready; the buyer
-- is told (ORDER_READY) and brings their handover code. Not this seller's: JA404 ORDER_NOT_FOUND; not
-- a PAID pick-up order: JA409 INVALID_STATE.
CREATE OR REPLACE FUNCTION fn_seller_mark_ready(p_viewer_id uuid, p_order_id uuid)
RETURNS TABLE (order_id uuid, order_status order_status, buyer_id uuid, notification_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o orders%ROWTYPE;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  PERFORM fn__assert_selling(p_viewer_id, false);
  o := fn__lock_order(p_order_id);
  IF o.seller_id IS DISTINCT FROM p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  ELSIF o.fulfilment <> 'PICKUP' OR o.status <> 'PAID' THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
  END IF;
  UPDATE orders x SET status = 'READY_FOR_PICKUP', ready_at = now() WHERE x.id = o.id;
  RETURN QUERY SELECT o.id, 'READY_FOR_PICKUP'::order_status, o.buyer_id,
                      fn__notify_order(o.buyer_id, p_viewer_id, 'ORDER_READY', o.id),
                      fn__order_event(o.id, 'ORDER', 'READY_FOR_PICKUP', 'SELLER', p_viewer_id);
END $$;
-- @end-function

-- @function orders/fn_set_cart_item.sql
-- PUT /cart/items/:optionId · DELETE /cart/items/:optionId (BR-SH-07, design §4.1): sets how many of
-- a product option are in the buyer's cart, 1–99; 0 removes the line. Setting a quantity also
-- records the current price as the one the buyer saw, which clears a PRICE_CHANGED flag. Only an
-- option on sale (JA404 PRODUCT_NOT_FOUND), never your own shop's (JA400 OWN_PRODUCT), no more than
-- the stock left (JA409 NOT_ENOUGH_STOCK), at most p_max_lines lines (JA409 CART_FULL).
CREATE OR REPLACE FUNCTION fn_set_cart_item(
  p_viewer_id  uuid,
  p_option_id  uuid,
  p_quantity   int,
  p_max_lines  int DEFAULT 50)
RETURNS TABLE (product_option_id uuid, quantity int, line_count int)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_seller uuid;
  v_price  bigint;
  v_left   int;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  IF p_quantity IS NULL OR p_quantity NOT BETWEEN 0 AND 99 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'CART_QUANTITY_INVALID';
  END IF;

  IF p_quantity = 0 THEN
    DELETE FROM cart_items c WHERE c.user_id = p_viewer_id AND c.product_option_id = p_option_id;
  ELSE
    SELECT p.seller_id, p.price_tzs INTO v_seller, v_price
    FROM product_options o JOIN products p ON p.id = o.product_id
    WHERE o.id = p_option_id AND o.removed_at IS NULL AND fn__product_on_sale(p_viewer_id, p.id);
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'PRODUCT_NOT_FOUND';
    ELSIF v_seller = p_viewer_id THEN
      RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'OWN_PRODUCT';
    END IF;

    SELECT o.stock - o.reserved + COALESCE((
             SELECT sum(i.quantity)::int FROM order_items i JOIN orders d ON d.id = i.order_id
             WHERE i.product_option_id = o.id AND d.buyer_id = p_viewer_id AND d.status = 'AWAITING_PAYMENT'), 0)
    INTO v_left FROM product_options o WHERE o.id = p_option_id;
    IF v_left < p_quantity THEN
      RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'NOT_ENOUGH_STOCK';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM cart_items c WHERE c.user_id = p_viewer_id AND c.product_option_id = p_option_id)
       AND (SELECT count(*) FROM cart_items c WHERE c.user_id = p_viewer_id) >= p_max_lines THEN
      RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'CART_FULL';
    END IF;

    INSERT INTO cart_items AS c (user_id, product_option_id, quantity, added_price_tzs)
    VALUES (p_viewer_id, p_option_id, p_quantity, v_price)
    ON CONFLICT (user_id, product_option_id)
    DO UPDATE SET quantity = EXCLUDED.quantity, added_price_tzs = EXCLUDED.added_price_tzs, updated_at = now();
  END IF;

  RETURN QUERY
  SELECT p_option_id, p_quantity, (SELECT count(*)::int FROM cart_items c WHERE c.user_id = p_viewer_id);
END $$;
-- @end-function

-- @function payments/fn__settle_success.sql
-- Money really moved for this attempt (design §6.3, §6.4 steps 5–6; BR-SH-09). The caller has
-- locked the bill, the order and the attempt, and checked the amount and merchant. What happens
-- depends on the order — a late success is never lost:
--   AWAITING_PAYMENT          → PAID: the stock it held is taken (stock and reserved go down);
--   CANCELLED, never paid     → PAID again if every line's stock is still free (event PAID_LATE);
--                               otherwise it stays CANCELLED with REFUND_OWED (the seller refunds);
--   already paid              → the attempt is a second payment: DOUBLE_PAID and REFUND_OWED.
-- On PAID: the bill is PAID, other open attempts SUPERSEDED, the buyer's cart lines for those options
-- deleted, a delivery row made for a delivery order, the handover code stored (only its HMAC and the
-- sealed copy the API made; BR-SH-18), and the seller (ORDER_PAID) and buyer (PAYMENT_RECEIVED) told.
-- Returns the notifications to push and the last event's seq.
CREATE OR REPLACE FUNCTION fn__settle_success(
  p_order_id       uuid,
  p_attempt_id     uuid,
  p_reference      text,
  p_amount_tzs     bigint,
  p_actor          order_actor,
  p_actor_id       uuid,
  p_handover_hash  bytea,
  p_handover_seal  bytea,
  OUT notification_ids uuid[],
  OUT seq bigint)
LANGUAGE plpgsql VOLATILE
SET search_path = public, pg_temp
AS $$
DECLARE
  o      orders%ROWTYPE;
  v_free boolean;
  v_late boolean;
BEGIN
  SELECT x.* INTO o FROM orders x WHERE x.id = p_order_id;
  notification_ids := '{}';

  UPDATE payment_attempts a SET status = 'SUCCEEDED', settled_at = now(), held_reason = NULL,
                                callback_reference = COALESCE(a.callback_reference, left(p_reference, 100)),
                                amount_tzs = COALESCE(p_amount_tzs, a.amount_tzs)
  WHERE a.id = p_attempt_id;
  UPDATE payment_bills b SET status = 'PAID', paid_at = COALESCE(b.paid_at, now()) WHERE b.order_id = o.id;
  PERFORM fn__order_event(o.id, 'PAYMENT', 'SUCCEEDED', p_actor, p_actor_id, NULL,
                          jsonb_build_object('attemptId', p_attempt_id));

  IF o.paid_at IS NULL AND o.status IN ('AWAITING_PAYMENT', 'CANCELLED') THEN
    v_late := o.status = 'CANCELLED';
    IF v_late THEN
      PERFORM 1 FROM product_options x JOIN order_items i ON i.product_option_id = x.id
      WHERE i.order_id = o.id ORDER BY x.id FOR UPDATE OF x;
      SELECT NOT EXISTS (
               SELECT 1 FROM order_items i LEFT JOIN product_options x ON x.id = i.product_option_id
               WHERE i.order_id = o.id AND (x.id IS NULL OR x.stock - x.reserved < i.quantity))
      INTO v_free;
    ELSE
      v_free := true;
    END IF;

    IF v_free THEN
      IF p_handover_hash IS NULL OR p_handover_seal IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'HANDOVER_CODE_REQUIRED';
      END IF;
      -- The stock: an unpaid order held it (reserved); a cancelled one gave it back, so only stock moves.
      UPDATE product_options x SET stock = x.stock - i.quantity,
                                   reserved = x.reserved - CASE WHEN v_late THEN 0 ELSE i.quantity END
      FROM order_items i WHERE i.order_id = o.id AND x.id = i.product_option_id;

      UPDATE orders x SET status = 'PAID', paid_at = now(), cancelled_at = NULL, cancelled_by = NULL,
                          cancel_reason = NULL, handover_hash = p_handover_hash, handover_sealed = p_handover_seal,
                          handover_tries = 0
      WHERE x.id = o.id;
      UPDATE payment_attempts a SET status = 'SUPERSEDED'
      WHERE a.order_id = o.id AND a.id <> p_attempt_id AND a.status IN ('CREATED', 'SENT', 'PENDING_CONFIRMATION');
      DELETE FROM cart_items c USING order_items i
      WHERE i.order_id = o.id AND c.user_id = o.buyer_id AND c.product_option_id = i.product_option_id;
      IF o.fulfilment = 'DELIVERY' THEN
        INSERT INTO deliveries (order_id) VALUES (o.id) ON CONFLICT DO NOTHING;
      END IF;

      seq := fn__order_event(o.id, 'ORDER', CASE WHEN v_late THEN 'PAID_LATE' ELSE 'PAID' END, p_actor, p_actor_id);
      notification_ids := array_remove(ARRAY[
        fn__notify_order(o.seller_id, o.buyer_id, 'ORDER_PAID', o.id),
        fn__notify_order(o.buyer_id, o.seller_id, 'PAYMENT_RECEIVED', o.id)], NULL);
      RETURN;
    END IF;

    -- Late, and the stock is gone: the money is the seller's to give back (D-23).
    UPDATE orders x SET flags = ARRAY(SELECT DISTINCT unnest(x.flags || 'REFUND_OWED'::order_flag) ORDER BY 1)
    WHERE x.id = o.id;
    seq := fn__order_event(o.id, 'PAYMENT', 'PAID_LATE_NO_STOCK', p_actor, p_actor_id, NULL,
                           jsonb_build_object('attemptId', p_attempt_id));
  ELSE
    -- A second payment for an order already paid.
    UPDATE orders x SET flags = ARRAY(SELECT DISTINCT unnest(x.flags || ARRAY['DOUBLE_PAID', 'REFUND_OWED']::order_flag[]) ORDER BY 1)
    WHERE x.id = o.id;
    seq := fn__order_event(o.id, 'PAYMENT', 'DOUBLE_PAID', p_actor, p_actor_id, NULL,
                           jsonb_build_object('attemptId', p_attempt_id));
  END IF;

  notification_ids := array_remove(ARRAY[
    fn__notify_order(o.seller_id, o.buyer_id, 'REFUND_OWED', o.id),
    fn__notify_order(o.buyer_id, o.seller_id, 'REFUND_OWED', o.id)], NULL);
END $$;
-- @end-function

-- @function payments/fn_apply_payment_result.sql
-- POST /payments/callback after the envelope checked out (G6), and every gateway status answer the
-- API or worker acted on (G5) (design §6.4; integration §4.6; security doc SP-04, SP-05, SP-06).
-- The API passes the parsed fields; in one transaction:
--   1. the result is recorded once per reference (payment_results, unique callback_reference); the
--      same reference again → result 'duplicate', nothing else happens;
--   2. the bill is found by our reference (KDL-…) or the gateway's; none → UNMATCHED, result
--      'payment_not_found' (the portal lists these);
--   3. the bill, its order and the attempt are locked, in that order;
--   4. the attempt: p_attempt_id when the API knows it (G5 for an attempt), else the open one, else
--      the newest EXPIRED or SUPERSEDED one; a success with none, or for one marked FAILED (a QR
--      scan, a payment made outside Kidili's prompts) gets a new QR attempt;
--   5. PENDING moves a SENT attempt to PENDING_CONFIRMATION; FAILED fails an open attempt (the buyer
--      can try again); SUCCESS whose amount is not the bill's or whose merchant is not the seller's
--      Lipa code — or a callback missing either — is HELD for an admin (SP-05), otherwise it settles
--      (fn__settle_success). A status answer (G5) carries no merchant and may carry no amount: it is
--      Kidili's own question about Kidili's bill.
-- Returns what the HTTP answer and the real-time events need.
CREATE OR REPLACE FUNCTION fn_apply_payment_result(
  p_source          payment_result_source,
  p_reference       text,
  p_bill_reference  text,
  p_outcome         payment_outcome,
  p_amount_tzs      bigint,
  p_merchant_code   text,
  p_transaction_ref text,
  p_result_code     text,
  p_result_message  text,
  p_source_ip       text,
  p_payload         jsonb,
  p_attempt_id      uuid,
  p_handover_hash   bytea,
  p_handover_seal   bytea)
RETURNS TABLE (
  result text, processing payment_result_processing, order_id uuid, attempt_id uuid,
  order_status order_status, attempt_status payment_attempt_status, flags order_flag[],
  buyer_id uuid, seller_id uuid, notification_ids uuid[], seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_result uuid;
  v_bill   uuid;
  b        payment_bills%ROWTYPE;
  o        orders%ROWTYPE;
  a        payment_attempts%ROWTYPE;
  v_proc   payment_result_processing := 'NO_CHANGE';
  v_reason text;
  v_notes  uuid[] := '{}';
  v_seq    bigint;
  v_ref    text := btrim(p_reference);
BEGIN
  IF length(v_ref) IS NULL OR length(v_ref) NOT BETWEEN 1 AND 100 OR p_outcome IS NULL OR p_source IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA422', MESSAGE = 'VALIDATION_FAILED';
  END IF;

  -- 1. Once per reference.
  INSERT INTO payment_results (source, callback_reference, bill_reference, outcome, amount_tzs, merchant_code,
                               transaction_ref, result_code, result_message, processing, source_ip, payload)
  VALUES (p_source, v_ref, left(btrim(p_bill_reference), 64), p_outcome, p_amount_tzs, left(btrim(p_merchant_code), 20),
          left(btrim(p_transaction_ref), 100), left(btrim(p_result_code), 20), left(btrim(p_result_message), 500),
          'NO_CHANGE', left(p_source_ip, 45), p_payload)
  ON CONFLICT (callback_reference) DO NOTHING
  RETURNING id INTO v_result;
  IF v_result IS NULL THEN
    RETURN QUERY
    SELECT 'duplicate', r.processing, d.id, r.attempt_id, d.status, x.status, d.flags, d.buyer_id, d.seller_id,
           '{}'::uuid[], NULL::bigint
    FROM payment_results r
    LEFT JOIN payment_bills pb ON pb.id = r.bill_id
    LEFT JOIN orders d ON d.id = pb.order_id
    LEFT JOIN payment_attempts x ON x.id = r.attempt_id
    WHERE r.callback_reference = v_ref;
    RETURN;
  END IF;

  -- 2. The bill.
  IF p_attempt_id IS NOT NULL THEN
    SELECT x.bill_id INTO v_bill FROM payment_attempts x WHERE x.id = p_attempt_id;
  ELSE
    SELECT x.id INTO v_bill FROM payment_bills x
    WHERE x.reference = btrim(p_bill_reference) OR x.gateway_ref = btrim(p_bill_reference)
    LIMIT 1;
  END IF;
  IF v_bill IS NULL THEN
    UPDATE payment_results r SET processing = 'UNMATCHED', reason = 'NO_BILL' WHERE r.id = v_result;
    RETURN QUERY SELECT 'payment_not_found', 'UNMATCHED'::payment_result_processing, NULL::uuid, NULL::uuid,
                        NULL::order_status, NULL::payment_attempt_status, NULL::order_flag[], NULL::uuid, NULL::uuid,
                        '{}'::uuid[], NULL::bigint;
    RETURN;
  END IF;

  -- 3. Locks: bill, order, attempt.
  SELECT x.* INTO b FROM payment_bills x WHERE x.id = v_bill FOR UPDATE;
  SELECT x.* INTO o FROM orders x WHERE x.id = b.order_id FOR UPDATE;

  -- 4. The attempt.
  IF p_attempt_id IS NOT NULL THEN
    SELECT x.* INTO a FROM payment_attempts x WHERE x.id = p_attempt_id FOR UPDATE;
  ELSE
    SELECT x.* INTO a FROM payment_attempts x
    WHERE x.bill_id = b.id AND x.status IN ('CREATED', 'SENT', 'PENDING_CONFIRMATION')
    ORDER BY x.created_at DESC LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN
      SELECT x.* INTO a FROM payment_attempts x
      WHERE x.bill_id = b.id AND x.status IN ('EXPIRED', 'SUPERSEDED')
      ORDER BY x.created_at DESC LIMIT 1 FOR UPDATE;
    END IF;
  END IF;
  -- A success with no attempt to settle, or for one already marked failed: money moved all the same.
  IF p_outcome = 'SUCCESS' AND (a.id IS NULL OR a.status = 'FAILED') THEN
    INSERT INTO payment_attempts (bill_id, order_id, buyer_id, channel, status, sent_at)
    VALUES (b.id, o.id, o.buyer_id, 'QR', 'SENT', now())
    RETURNING * INTO a;
  END IF;

  -- 5. The outcome.
  IF a.id IS NULL THEN
    v_reason := 'NO_OPEN_ATTEMPT';
  ELSIF p_outcome = 'PENDING' THEN
    IF a.status IN ('CREATED', 'SENT') THEN
      UPDATE payment_attempts x SET status = 'PENDING_CONFIRMATION', gateway_message = left(btrim(p_result_message), 500)
      WHERE x.id = a.id;
      v_seq := fn__order_event(o.id, 'PAYMENT', 'PENDING_CONFIRMATION', 'SYSTEM', NULL, NULL, jsonb_build_object('attemptId', a.id));
      v_proc := 'APPLIED';
    END IF;
  ELSIF p_outcome = 'FAILED' THEN
    IF a.status IN ('CREATED', 'SENT', 'PENDING_CONFIRMATION') THEN
      UPDATE payment_attempts x SET status = 'FAILED', settled_at = now(),
                                    gateway_message = left(btrim(p_result_message), 500)
      WHERE x.id = a.id;
      v_seq := fn__order_event(o.id, 'PAYMENT', 'FAILED', 'SYSTEM', NULL, left(btrim(p_result_message), 500),
                               jsonb_build_object('attemptId', a.id));
      v_proc := 'APPLIED';
    END IF;
  ELSIF a.status IN ('SUCCEEDED', 'HELD') THEN
    v_reason := 'ATTEMPT_' || a.status;
  ELSE
    v_reason := CASE
      WHEN p_amount_tzs IS NULL AND p_source = 'CALLBACK' THEN 'AMOUNT_MISSING'
      WHEN p_amount_tzs IS NOT NULL AND p_amount_tzs <> b.amount_tzs THEN 'AMOUNT_MISMATCH'
      WHEN NULLIF(btrim(p_merchant_code), '') IS NULL AND p_source = 'CALLBACK' THEN 'MERCHANT_MISSING'
      WHEN NULLIF(btrim(p_merchant_code), '') IS NOT NULL AND btrim(p_merchant_code) <> b.merchant_code THEN 'MERCHANT_MISMATCH'
    END;
    IF v_reason IS NOT NULL THEN
      UPDATE payment_attempts x SET status = 'HELD', held_reason = v_reason, settled_at = now(),
                                    callback_reference = COALESCE(x.callback_reference, v_ref),
                                    amount_tzs = p_amount_tzs
      WHERE x.id = a.id;
      v_seq := fn__order_event(o.id, 'PAYMENT', 'HELD', 'SYSTEM', NULL, NULL,
                               jsonb_build_object('attemptId', a.id, 'reason', v_reason));
      v_proc := 'HELD';
    ELSE
      SELECT s.notification_ids, s.seq INTO v_notes, v_seq
      FROM fn__settle_success(o.id, a.id, v_ref, p_amount_tzs, 'SYSTEM', NULL, p_handover_hash, p_handover_seal) s;
      v_proc := 'APPLIED';
    END IF;
  END IF;

  UPDATE payment_results r SET bill_id = b.id, attempt_id = a.id, processing = v_proc,
                               reason = CASE WHEN v_proc = 'APPLIED' THEN NULL ELSE v_reason END
  WHERE r.id = v_result;

  RETURN QUERY
  SELECT 'processed', v_proc, d.id, a.id, d.status, x.status, d.flags, d.buyer_id, d.seller_id, v_notes, v_seq
  FROM orders d LEFT JOIN payment_attempts x ON x.id = a.id
  WHERE d.id = o.id;
END $$;
-- @end-function

-- @function payments/fn_expire_payment_attempt.sql
-- Worker job payment.timeout (design §5.4, §7.4): once the worker found nothing paid (G5 when the
-- gateway allows it), a SENT or PENDING_CONFIRMATION attempt past expires_at becomes EXPIRED and the
-- app offers Send again. A late success still settles it (fn__settle_success). Anything else changes
-- nothing (changed = false), so the job is safe to run twice.
CREATE OR REPLACE FUNCTION fn_expire_payment_attempt(p_attempt_id uuid)
RETURNS TABLE (attempt_id uuid, order_id uuid, buyer_id uuid, status payment_attempt_status, changed boolean, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  a     payment_attempts%ROWTYPE;
  v_seq bigint;
BEGIN
  SELECT x.* INTO a FROM payment_attempts x WHERE x.id = p_attempt_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'PAYMENT_NOT_FOUND';
  END IF;
  PERFORM fn__lock_order(a.order_id);
  SELECT x.* INTO a FROM payment_attempts x WHERE x.id = p_attempt_id FOR UPDATE;

  IF a.status IN ('SENT', 'PENDING_CONFIRMATION') AND a.expires_at <= now() THEN
    UPDATE payment_attempts x SET status = 'EXPIRED' WHERE x.id = a.id;
    v_seq := fn__order_event(a.order_id, 'PAYMENT', 'EXPIRED', 'SYSTEM', NULL, NULL, jsonb_build_object('attemptId', a.id));
  END IF;
  RETURN QUERY SELECT x.id, x.order_id, x.buyer_id, x.status, v_seq IS NOT NULL, v_seq
               FROM payment_attempts x WHERE x.id = a.id;
END $$;
-- @end-function

-- @function payments/fn_expire_unpaid_order.sql
-- Worker job order.payment-deadline (design §5.4, §7.4; P-6): once the worker has asked the gateway
-- one last time (G5) and nothing was paid, an order still AWAITING_PAYMENT past payment_due_at is
-- cancelled (PAYMENT_TIMEOUT) and its stock released. Anything else — paid meanwhile, cancelled, the
-- deadline not reached — changes nothing (cancelled = false), so the job is safe to run twice.
CREATE OR REPLACE FUNCTION fn_expire_unpaid_order(p_order_id uuid)
RETURNS TABLE (order_id uuid, cancelled boolean, buyer_id uuid, seller_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o     orders%ROWTYPE;
  v_seq bigint;
BEGIN
  o := fn__lock_order(p_order_id);
  IF o.status <> 'AWAITING_PAYMENT' OR o.payment_due_at > now() THEN
    RETURN QUERY SELECT o.id, false, o.buyer_id, o.seller_id, NULL::bigint;
    RETURN;
  END IF;
  v_seq := fn__cancel_unpaid(o.id, 'SYSTEM', NULL, 'PAYMENT_TIMEOUT');
  RETURN QUERY SELECT o.id, true, o.buyer_id, o.seller_id, v_seq;
END $$;
-- @end-function

-- @function payments/fn_get_attempt_context.sql
-- For the API and the payment jobs (design §5.3, §7.4): what calling the gateway about an attempt
-- needs — the bill's references, amount and Lipa code, the channel and number, the state and the
-- clocks, the buyer. Not for the app: POST /payments/:id/check checks the buyer first. Unknown:
-- JA404 PAYMENT_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn_get_attempt_context(p_attempt_id uuid)
RETURNS TABLE (
  attempt_id uuid, order_id uuid, order_number bigint, order_status order_status, buyer_id uuid,
  channel payment_channel, msisdn varchar, status payment_attempt_status, bill_id uuid,
  bill_reference varchar, gateway_ref varchar, amount_tzs bigint, merchant_code varchar,
  created_at timestamptz, sent_at timestamptz, expires_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  IF NOT EXISTS (SELECT 1 FROM payment_attempts a WHERE a.id = p_attempt_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'PAYMENT_NOT_FOUND';
  END IF;
  RETURN QUERY
  SELECT a.id, o.id, o.number, o.status, o.buyer_id, a.channel, a.msisdn, a.status, b.id, b.reference,
         b.gateway_ref, b.amount_tzs, b.merchant_code, a.created_at, a.sent_at, a.expires_at
  FROM payment_attempts a
  JOIN orders o ON o.id = a.order_id
  JOIN payment_bills b ON b.id = a.bill_id
  WHERE a.id = p_attempt_id;
END $$;
-- @end-function

-- @function payments/fn_get_bill_to_issue.sql
-- For the API and the bill.issue job (design §5.2; integration §4.1): what G1 needs for a bill — the
-- reference, amount, the seller's Lipa code, the deadline, the order number and the buyer's name
-- (display name, else username; empty when the account is gone). Unknown: JA404 BILL_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn_get_bill_to_issue(p_bill_id uuid)
RETURNS TABLE (
  bill_id uuid, order_id uuid, order_number bigint, order_status order_status, reference varchar,
  amount_tzs bigint, merchant_code varchar, expires_at timestamptz, status bill_status, tries int,
  buyer_name varchar)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  IF NOT EXISTS (SELECT 1 FROM payment_bills b WHERE b.id = p_bill_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'BILL_NOT_FOUND';
  END IF;
  RETURN QUERY
  SELECT b.id, o.id, o.number, o.status, b.reference, b.amount_tzs, b.merchant_code, b.expires_at, b.status,
         b.tries, COALESCE(NULLIF(btrim(u.display_name), ''), u.username::varchar, '')::varchar
  FROM payment_bills b
  JOIN orders o ON o.id = b.order_id
  LEFT JOIN users u ON u.id = o.buyer_id
  WHERE b.id = p_bill_id;
END $$;
-- @end-function

-- @function payments/fn_get_payment_attempt.sql
-- GET /payments/:id (design §5.3, §7.3; the pay screen polls it every 5 s): the buyer's own attempt,
-- its state and the gateway's message, with the order's state. Anyone else: JA404 PAYMENT_NOT_FOUND.
CREATE OR REPLACE FUNCTION fn_get_payment_attempt(p_viewer_id uuid, p_attempt_id uuid)
RETURNS TABLE (
  attempt_id uuid, order_id uuid, order_number bigint, order_status order_status, channel payment_channel,
  status payment_attempt_status, msisdn varchar, amount_tzs bigint, gateway_message varchar, qr_payload text,
  created_at timestamptz, sent_at timestamptz, expires_at timestamptz, settled_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  IF NOT EXISTS (SELECT 1 FROM payment_attempts a JOIN orders o ON o.id = a.order_id
                 WHERE a.id = p_attempt_id AND o.buyer_id = p_viewer_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'PAYMENT_NOT_FOUND';
  END IF;
  RETURN QUERY
  SELECT a.id, o.id, o.number, o.status, a.channel, a.status, a.msisdn, b.amount_tzs, a.gateway_message,
         CASE WHEN a.channel = 'QR' THEN b.qr_payload END,
         a.created_at, a.sent_at, a.expires_at, a.settled_at
  FROM payment_attempts a
  JOIN orders o ON o.id = a.order_id
  JOIN payment_bills b ON b.id = a.bill_id
  WHERE a.id = p_attempt_id;
END $$;
-- @end-function

-- @function payments/fn_list_payment_work.sql
-- The payment jobs' sweep (design §7.4): besides the BullMQ job each step schedules, the worker lists
-- what is due so nothing is missed after a restart. p_kind:
--   BILLS     bills still PENDING for an order awaiting payment (bill.issue);
--   ATTEMPTS  SENT or PENDING_CONFIRMATION attempts: past expires_at (payment.timeout), and every
--             open CARD attempt (payment.card-poll; the card page has no callback);
--   ORDERS    orders AWAITING_PAYMENT past payment_due_at (order.payment-deadline).
-- Oldest first, at most p_limit (1–500).
CREATE OR REPLACE FUNCTION fn_list_payment_work(p_kind text, p_limit int DEFAULT 100)
RETURNS TABLE (kind text, id uuid, order_id uuid, channel payment_channel, gateway_ref varchar, due_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_limit int := LEAST(GREATEST(COALESCE(p_limit, 100), 1), 500);
BEGIN
  IF p_kind = 'BILLS' THEN
    RETURN QUERY
    SELECT 'BILLS', b.id, o.id, NULL::payment_channel, b.gateway_ref, b.created_at
    FROM payment_bills b JOIN orders o ON o.id = b.order_id
    WHERE b.status = 'PENDING' AND o.status = 'AWAITING_PAYMENT'
    ORDER BY b.created_at LIMIT v_limit;
  ELSIF p_kind = 'ATTEMPTS' THEN
    RETURN QUERY
    SELECT 'ATTEMPTS', a.id, a.order_id, a.channel, b.gateway_ref, a.expires_at
    FROM payment_attempts a JOIN payment_bills b ON b.id = a.bill_id
    WHERE a.status IN ('SENT', 'PENDING_CONFIRMATION') AND (a.expires_at <= now() OR a.channel = 'CARD')
    ORDER BY a.expires_at LIMIT v_limit;
  ELSIF p_kind = 'ORDERS' THEN
    RETURN QUERY
    SELECT 'ORDERS', o.id, o.id, NULL::payment_channel, b.gateway_ref, o.payment_due_at
    FROM orders o JOIN payment_bills b ON b.order_id = o.id
    WHERE o.status = 'AWAITING_PAYMENT' AND o.payment_due_at <= now()
    ORDER BY o.payment_due_at LIMIT v_limit;
  ELSE
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'VALIDATION_FAILED';
  END IF;
END $$;
-- @end-function

-- @function payments/fn_record_attempt_failed.sql
-- After the gateway refused a push or the card page (Status ≠ 0, a network error; design §5.3): a
-- CREATED attempt becomes FAILED with the gateway's message, which the app shows (for example
-- "Invalid MSISDN format"). Anything else is left alone. Returns the event's seq when it moved.
CREATE OR REPLACE FUNCTION fn_record_attempt_failed(p_attempt_id uuid, p_gateway_message text, p_request_log jsonb)
RETURNS TABLE (attempt_id uuid, order_id uuid, buyer_id uuid, status payment_attempt_status, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  a     payment_attempts%ROWTYPE;
  v_seq bigint;
BEGIN
  SELECT x.* INTO a FROM payment_attempts x WHERE x.id = p_attempt_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'PAYMENT_NOT_FOUND';
  END IF;
  PERFORM fn__lock_order(a.order_id);
  SELECT x.* INTO a FROM payment_attempts x WHERE x.id = p_attempt_id FOR UPDATE;

  IF a.status = 'CREATED' THEN
    UPDATE payment_attempts x SET status = 'FAILED', settled_at = now(),
                                  gateway_message = left(btrim(p_gateway_message), 500),
                                  request_log = COALESCE(p_request_log, x.request_log)
    WHERE x.id = a.id;
    v_seq := fn__order_event(a.order_id, 'PAYMENT', 'FAILED', 'SYSTEM', NULL, left(btrim(p_gateway_message), 500),
                             jsonb_build_object('attemptId', a.id));
  END IF;
  RETURN QUERY SELECT x.id, x.order_id, x.buyer_id, x.status, v_seq FROM payment_attempts x WHERE x.id = a.id;
END $$;
-- @end-function

-- @function payments/fn_record_attempt_sent.sql
-- After the gateway accepted a push (G2 / G3) or opened the card page (G4) (design §5.3): a CREATED
-- attempt becomes SENT and expires p_expires_seconds later (3 minutes for a push, 30 for the card
-- page; settings in the API). A callback can arrive before this is recorded: then the attempt has
-- already moved and only the provider reference and the masked log are kept. Returns the event's
-- seq when it moved, for payment.updated.
CREATE OR REPLACE FUNCTION fn_record_attempt_sent(
  p_attempt_id      uuid,
  p_provider_ref    text,
  p_gateway_message text,
  p_request_log     jsonb,
  p_expires_seconds int)
RETURNS TABLE (attempt_id uuid, order_id uuid, buyer_id uuid, status payment_attempt_status, expires_at timestamptz, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  a     payment_attempts%ROWTYPE;
  v_seq bigint;
BEGIN
  SELECT x.* INTO a FROM payment_attempts x WHERE x.id = p_attempt_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'PAYMENT_NOT_FOUND';
  END IF;
  PERFORM fn__lock_order(a.order_id);
  SELECT x.* INTO a FROM payment_attempts x WHERE x.id = p_attempt_id FOR UPDATE;

  UPDATE payment_attempts x SET provider_ref = COALESCE(left(btrim(p_provider_ref), 100), x.provider_ref),
                                gateway_message = COALESCE(left(btrim(p_gateway_message), 500), x.gateway_message),
                                request_log = COALESCE(p_request_log, x.request_log)
  WHERE x.id = a.id;
  IF a.status = 'CREATED' THEN
    UPDATE payment_attempts x SET status = 'SENT', sent_at = now(),
                                  expires_at = now() + make_interval(secs => GREATEST(p_expires_seconds, 1))
    WHERE x.id = a.id;
    v_seq := fn__order_event(a.order_id, 'PAYMENT', 'SENT', 'SYSTEM', NULL, NULL, jsonb_build_object('attemptId', a.id));
  END IF;
  RETURN QUERY SELECT x.id, x.order_id, x.buyer_id, x.status, x.expires_at, v_seq FROM payment_attempts x WHERE x.id = a.id;
END $$;
-- @end-function

-- @function payments/fn_record_bill_failed.sql
-- After G1 failed (design §5.2): counts the try and keeps the gateway's message. With p_give_up (the
-- bill.issue job's retries ran out, or the deadline is near) a PENDING bill becomes FAILED and the
-- buyer is told (order.updated); the buyer can ask again (fn_retry_bill). Only a PENDING bill
-- changes.
CREATE OR REPLACE FUNCTION fn_record_bill_failed(
  p_bill_id     uuid,
  p_error       text,
  p_give_up     boolean,
  p_request_log jsonb)
RETURNS TABLE (order_id uuid, bill_status bill_status, tries int, buyer_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  b     payment_bills%ROWTYPE;
  o     orders%ROWTYPE;
  v_seq bigint;
BEGIN
  SELECT x.* INTO b FROM payment_bills x WHERE x.id = p_bill_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'BILL_NOT_FOUND';
  END IF;
  SELECT x.* INTO o FROM orders x WHERE x.id = b.order_id FOR UPDATE;

  IF b.status = 'PENDING' THEN
    UPDATE payment_bills x SET tries = x.tries + 1, last_error = left(btrim(p_error), 500), request_log = p_request_log,
                               status = CASE WHEN p_give_up THEN 'FAILED' ELSE 'PENDING' END::bill_status
    WHERE x.id = b.id
    RETURNING x.status, x.tries INTO b.status, b.tries;
    IF b.status = 'FAILED' THEN
      v_seq := fn__order_event(o.id, 'PAYMENT', 'BILL_FAILED', 'SYSTEM', NULL);
    END IF;
  END IF;
  RETURN QUERY SELECT o.id, b.status, b.tries, o.buyer_id, v_seq;
END $$;
-- @end-function

-- @function payments/fn_record_bill_issued.sql
-- After G1 answered with Status 0 and a reference (design §5.2; integration §4.1): the bill keeps the
-- gateway's own reference and QR and becomes ISSUED, so payments can start. When the order was
-- cancelled or paid meanwhile, the reference and QR are still kept (a late payment can name them)
-- and the state is left alone. request_log is the masked request and answer (SP-11). Returns the
-- event's seq when the bill became ISSUED, for order.updated.
CREATE OR REPLACE FUNCTION fn_record_bill_issued(
  p_bill_id     uuid,
  p_gateway_ref text,
  p_qr_payload  text,
  p_request_log jsonb)
RETURNS TABLE (order_id uuid, bill_status bill_status, order_status order_status, buyer_id uuid, seq bigint)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  b     payment_bills%ROWTYPE;
  o     orders%ROWTYPE;
  v_seq bigint;
BEGIN
  IF length(btrim(COALESCE(p_gateway_ref, ''))) NOT BETWEEN 1 AND 64 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'BILL_INVALID';
  END IF;
  SELECT x.* INTO b FROM payment_bills x WHERE x.id = p_bill_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'BILL_NOT_FOUND';
  END IF;
  SELECT x.* INTO o FROM orders x WHERE x.id = b.order_id FOR UPDATE;

  UPDATE payment_bills x SET gateway_ref = btrim(p_gateway_ref), qr_payload = NULLIF(btrim(p_qr_payload), ''),
                             request_log = p_request_log, last_error = NULL,
                             issued_at = COALESCE(x.issued_at, now()),
                             status = CASE WHEN x.status IN ('PENDING', 'FAILED') AND o.status = 'AWAITING_PAYMENT'
                                           THEN 'ISSUED' ELSE x.status END
  WHERE x.id = b.id
  RETURNING x.status INTO b.status;

  IF b.status = 'ISSUED' THEN
    v_seq := fn__order_event(o.id, 'PAYMENT', 'BILL_ISSUED', 'SYSTEM', NULL);
  END IF;
  RETURN QUERY SELECT o.id, b.status, o.status, o.buyer_id, v_seq;
END $$;
-- @end-function

-- @function payments/fn_retry_bill.sql
-- POST /orders/:id/bill/retry (design §5.2): the buyer asks again for a bill that FAILED; it goes
-- back to PENDING and the API calls G1 (bill_id returned). A bill still PENDING or already ISSUED
-- is returned as it is. Not theirs: JA404 ORDER_NOT_FOUND; not awaiting payment: JA409
-- ORDER_NOT_AWAITING_PAYMENT.
CREATE OR REPLACE FUNCTION fn_retry_bill(p_viewer_id uuid, p_order_id uuid)
RETURNS TABLE (bill_id uuid, bill_status bill_status)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  o orders%ROWTYPE;
  b payment_bills%ROWTYPE;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  o := fn__lock_order(p_order_id);
  IF o.buyer_id IS DISTINCT FROM p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  ELSIF o.status <> 'AWAITING_PAYMENT' OR o.payment_due_at <= now() THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'ORDER_NOT_AWAITING_PAYMENT';
  END IF;
  UPDATE payment_bills x SET status = 'PENDING' WHERE x.order_id = o.id AND x.status = 'FAILED';
  SELECT x.* INTO b FROM payment_bills x WHERE x.order_id = o.id;
  RETURN QUERY SELECT b.id, b.status;
END $$;
-- @end-function

-- @function payments/fn_start_payment_attempt.sql
-- POST /orders/:id/payments (BR-SH-08, design §5.3, §5.5; security doc SP-07): the buyer starts paying
-- an order by a push prompt (MPESA, MIXX, AIRTEL, HALOPESA, AZAMPESA, TPESA, JAMII_WALLET; msisdn
-- 255XXXXXXXXX, else JA400 MSISDN_INVALID), the card page (CARD) or the QR (QR). The attempt is
-- written before the gateway is called; the API then calls it with what is returned and records
-- the answer (fn_record_attempt_sent / _failed). Refusals:
--   JA404 ORDER_NOT_FOUND (not theirs); JA409 ALREADY_PAID; JA409 ORDER_NOT_AWAITING_PAYMENT
--   (cancelled, or past its deadline); JA409 PAYMENT_NOT_READY (the bill is not ISSUED);
--   JA409 PAYMENT_IN_PROGRESS — one live push or card attempt at a time: one younger than
--   p_wait_seconds makes the new one wait (DETAIL: the seconds left); an older one is SUPERSEDED,
--   and a success that still arrives for it settles the order (fn__settle_success);
--   JA429 TOO_MANY_PAYMENT_REQUESTS — at most p_max_pushes push attempts per order. The limits per
--   phone number and per buyer are Redis counters in the API (SP-07).
-- QR needs no gateway call: its attempt is SENT at once, expires with the order, and a newer push or
-- card attempt supersedes it; asking for QR again returns the open one. Idempotency-Key: a repeat
-- returns the first attempt (replayed = true).
CREATE OR REPLACE FUNCTION fn_start_payment_attempt(
  p_viewer_id       uuid,
  p_order_id        uuid,
  p_channel         payment_channel,
  p_msisdn          text,
  p_idempotency_key text,
  p_request_hash    text,
  p_max_pushes      int DEFAULT 5,
  p_wait_seconds    int DEFAULT 60)
RETURNS TABLE (
  attempt_id uuid, status payment_attempt_status, channel payment_channel, msisdn varchar,
  replayed boolean, order_number bigint, bill_reference varchar, gateway_ref varchar,
  amount_tzs bigint, merchant_code varchar, qr_payload text, expires_at timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  c_route  constant text := 'POST /orders/:id/payments';
  v_replay jsonb;
  o        orders%ROWTYPE;
  b        payment_bills%ROWTYPE;
  v_live   payment_attempts%ROWTYPE;
  v_push   boolean := p_channel NOT IN ('CARD', 'QR');
  v_msisdn text := CASE WHEN p_channel NOT IN ('CARD', 'QR') THEN p_msisdn END;
  v_id     uuid;
  v_left   int;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);
  IF p_channel IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'PAYMENT_CHANNEL_INVALID';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    v_replay := fn__claim_idempotency_key(p_viewer_id, p_idempotency_key, c_route, p_request_hash);
    IF v_replay IS NOT NULL THEN
      RETURN QUERY
      SELECT a.id, a.status, a.channel, a.msisdn, true, d.number, x.reference, x.gateway_ref, x.amount_tzs,
             x.merchant_code, x.qr_payload, a.expires_at
      FROM payment_attempts a JOIN payment_bills x ON x.id = a.bill_id JOIN orders d ON d.id = a.order_id
      WHERE a.id = (v_replay->>'attemptId')::uuid;
      RETURN;
    END IF;
  END IF;

  o := fn__lock_order(p_order_id);
  IF o.buyer_id IS DISTINCT FROM p_viewer_id THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'ORDER_NOT_FOUND';
  ELSIF o.paid_at IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'ALREADY_PAID';
  ELSIF o.status <> 'AWAITING_PAYMENT' OR o.payment_due_at <= now() THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'ORDER_NOT_AWAITING_PAYMENT';
  END IF;
  SELECT x.* INTO b FROM payment_bills x WHERE x.order_id = o.id;
  IF b.status <> 'ISSUED' OR (p_channel = 'QR' AND b.qr_payload IS NULL) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'PAYMENT_NOT_READY';
  END IF;
  IF v_push AND (v_msisdn IS NULL OR v_msisdn !~ '^255[0-9]{9}$') THEN
    RAISE EXCEPTION USING ERRCODE = 'JA400', MESSAGE = 'MSISDN_INVALID';
  END IF;

  IF p_channel = 'QR' THEN
    SELECT a.* INTO v_live FROM payment_attempts a
    WHERE a.order_id = o.id AND a.channel = 'QR' AND a.status = 'SENT'
    ORDER BY a.created_at DESC LIMIT 1 FOR UPDATE;
    IF FOUND THEN
      v_id := v_live.id;
    END IF;
  ELSE
    SELECT a.* INTO v_live FROM payment_attempts a
    WHERE a.order_id = o.id AND a.channel <> 'QR' AND a.status IN ('CREATED', 'SENT', 'PENDING_CONFIRMATION')
    ORDER BY a.created_at DESC LIMIT 1 FOR UPDATE;
    IF FOUND THEN
      v_left := CEIL(EXTRACT(EPOCH FROM v_live.created_at + make_interval(secs => p_wait_seconds) - now()))::int;
      IF v_left > 0 THEN
        RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'PAYMENT_IN_PROGRESS', DETAIL = v_left::text;
      END IF;
    END IF;
    IF v_push AND (SELECT count(*) FROM payment_attempts a
                   WHERE a.order_id = o.id AND a.channel NOT IN ('CARD', 'QR')) >= p_max_pushes THEN
      RAISE EXCEPTION USING ERRCODE = 'JA429', MESSAGE = 'TOO_MANY_PAYMENT_REQUESTS';
    END IF;
    UPDATE payment_attempts a SET status = 'SUPERSEDED'
    WHERE a.order_id = o.id AND a.status IN ('CREATED', 'SENT', 'PENDING_CONFIRMATION');
  END IF;

  IF v_id IS NULL THEN
    INSERT INTO payment_attempts (bill_id, order_id, buyer_id, channel, msisdn, status, sent_at, expires_at)
    VALUES (b.id, o.id, p_viewer_id, p_channel, v_msisdn,
            CASE WHEN p_channel = 'QR' THEN 'SENT' ELSE 'CREATED' END::payment_attempt_status,
            CASE WHEN p_channel = 'QR' THEN now() END,
            CASE WHEN p_channel = 'QR' THEN o.payment_due_at END)
    RETURNING id INTO v_id;
    PERFORM fn__order_event(o.id, 'PAYMENT', CASE WHEN p_channel = 'QR' THEN 'SENT' ELSE 'CREATED' END,
                            'BUYER', p_viewer_id, NULL,
                            jsonb_build_object('attemptId', v_id, 'channel', p_channel));
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    UPDATE idempotency_keys k SET response_body = jsonb_build_object('attemptId', v_id)
    WHERE k.user_id = p_viewer_id AND k.key = p_idempotency_key;
  END IF;

  RETURN QUERY
  SELECT a.id, a.status, a.channel, a.msisdn, false, o.number, b.reference, b.gateway_ref, b.amount_tzs,
         b.merchant_code, b.qr_payload, a.expires_at
  FROM payment_attempts a WHERE a.id = v_id;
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
