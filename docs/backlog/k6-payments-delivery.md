# Backlog — K6 cart, payments and delivery tracking

To-do list for paying in Shops and following the delivery, prepared on 2026-11-20 after the owner
chose the Jamii billing gateway (push payment and Visa / Mastercard, straight to the seller's Lipa
account: D-23, D-24). It breaks Increment K's **K6c**, **K6d** and **K6e** into tasks and adds
**K6f** delivery tracking. The stage rows in [Increment K](kidili.md) point here.

- **Integration (the wire format):** [10 Payment gateway integration](../10-payment-integration.md)
- **Design (cart, states, events, delivery):** [11 Payment, cart and delivery design](../11-payment-design.md)
- **Security (threats, controls SP-01…20):** [12 Payment security](../12-payment-security.md)

**Nothing is built yet.** The owner asked for the documents and this list first.

Columns as in [kidili.md](kidili.md#status): **To do → In progress → Review → Done**, plus
**Blocked**. Phases go through the layers in order (docs → database → backend → mobile → admin →
UAT); each phase ends at an exit gate. Sizes are S / M / L, not time. The fake payment provider means
phases P1–P4 do not wait for the gateway's credentials; only P6.2 does.

## P0 — Decisions, documents and the gateway team

| # | Task | Size | Layer | State | Depends | Notes |
|---|---|---|---|---|---|---|
| P0.1 | Owner confirms **D-23** (paid straight to the seller; no payouts) knowing the trade in design §2, and **P-1…P-7** (per-shop checkout, QR, agents as accounts, handover code, foreground location without a map, 30-minute stock hold, completion 3 days after delivery) | S | owner | Done | — | Design §2. Confirmed by the owner 2026-11-20, unchanged |
| P0.2 | Ask the gateway team for **Kidili's own** credentials: client id, secret, key id, channel id, ext system code, requested-by code, the gateway's public key; callback client id, secret, key id; card merchant code and API key | S | owner · ops | To do | P0.1 | Integration §6. Never the ordering platform's |
| P0.3 | Make Kidili's **callback key pair** (RSA 3072) on the UAT host; give the gateway team the public key and its key id | S | ops | To do | P0.2 | SP-09, SP-10. Private key 0400, never in git |
| P0.4 | Gateway team answers **Q-G1…Q-G11**; record the answers in integration §10 | S | owner · ops | To do | P0.2 | Q-G1 (callback reachability) and Q-G2 (checksum) matter most |
| P0.5 | Rewrite BRS §8.14 (BR-SH-08, 12, 13, 14; new BR-SH-17 agents, 18 handover code, 19 live delivery tracking), TRD §19.4 and §19.2, Schema §20, App Flow §16.8, §16.9, §16.11 from the design | M | docs | To do | P0.1 | Design §16; in the same commit as the first P1 task |
| P0.6 | Privacy notice: phone and address shared with the delivery agent, agent location shared with the buyer and kept 7 days. Seller rules: refunds are the seller's to make | S | docs · owner | To do | P0.1 | SP-15 |
| P0.7 | Release tracker: C5 and D6 answered by D-24; new rows for the credentials, callback reachability, NTP on the hosts, HTTPS on the gateway (AR-1), card merchant account | S | docs | To do | P0.1 | [08](../08-release-readiness-tracker.md) |

**Exit P0:** the owner has confirmed (or changed) D-23 and P-1…P-7; the documents say what will be
built; the credentials and answers are asked for.

## P1 — Database (Schema "Changes in version" per migration)

| # | Task | Size | Layer | State | Depends | Notes |
|---|---|---|---|---|---|---|
| P1.1 | Migration `k_orders_enums`: `order_status`, `fulfilment`, `order_actor`, `order_flag`, `bill_status`, `payment_channel`, `payment_attempt_status`, `callback_processing`, `delivery_status`, `agent_status`; new `notification_type` and `moderation_action_type` values | S | db | To do | P0.5 | Design §11 |
| P1.2 | Migration `k_cart_orders`: `cart_items`, `orders` (number sequence), `order_items`, `order_events`. Procedures: `fn_get_cart`, `fn_set_cart_item`, `fn_clear_cart_shop`, `fn_place_order` (stock reserved), `fn_cancel_unpaid_order` (stock released), `fn_get_order`, `fn_get_orders`, `fn_get_order_events` | M | db | To do | P1.1 | SP-06, SP-08; flags for changed lines (design §4.1) |
| P1.3 | Migration `k_payments`: `payment_bills`, `payment_attempts`, `payment_callbacks`. Procedures: `fn_record_bill_issued`, `fn_record_bill_failed`, `fn_start_payment_attempt` (one live attempt, refusals), `fn_record_attempt_sent` / `_failed` / `_expired`, `fn_apply_payment_callback`, `fn_apply_payment_result` (late, double, HELD) | L | db | To do | P1.2 | Design §6.2–§6.4; SP-04, SP-05 |
| P1.4 | Migration `k_deliveries`: `shop_agents`, `deliveries`, `delivery_locations`. Procedures: agents invite / answer / remove, `fn_assign_delivery`, `fn_delivery_collected`, `fn_delivery_start`, `fn_add_delivery_locations`, `fn_delivery_handover` (tries, lock), `fn_delivery_failed`, `fn_purge_delivery_locations` | M | db | To do | P1.2 | Design §9; SP-15, SP-16 |
| P1.5 | Order life after payment: `fn_seller_mark_ready`, `fn_seller_cancel_paid_order` (REFUND_OWED), `fn_confirm_received`, `fn_raise_order_problem`, `fn_auto_complete_orders`; admin `fn_admin_list_orders`, `fn_admin_get_order`, `fn_admin_list_payments`, `fn_admin_resolve_payment`, `fn_admin_decide_order_problem`, `fn_admin_record_refund`, `fn_admin_unlock_handover` | M | db | To do | P1.3, P1.4 | SP-19 |
| P1.6 | Database tests (`orders`, `payments`, `deliveries` db-specs): every move and refusal; stock; duplicate and racing callbacks (two connections); late success with and without stock; double payment; HELD on amount and merchant; handover lock; another user's order not found; drift check | M | db | To do | P1.2–P1.5 | Design §15 |

**Exit P1:** db tests and the drift check green; Schema has a "Changes in version" section for each
migration; §20's draft rows for cart to ledger are gone.

## P2 — Backend

| # | Task | Size | Layer | State | Depends | Notes |
|---|---|---|---|---|---|---|
| P2.1 | `infrastructure/payments/jamii-envelope.ts`: build and open packets, signature, canonical-JSON checksum (integration §3). Fixtures made with the ordering platform's PHP (test keys only) so packets open both ways | M | api | To do | — | Can start before P1. Integration §3.3 |
| P2.2 | `PaymentProvider` interface, typed errors, `FakePaymentProvider` (outcome by the number's last digit; test-only callback path refused in production) | S | api | To do | P2.1 | Design §8.2; SP-01 |
| P2.3 | `JamiiGatewayProvider`: G1, G2, G3, G4 (token in Redis, one retry on 401), G5; 15 s timeouts; circuit breaker; masked request logs | M | api | To do | P2.2 | Integration §4; SP-09, SP-11, SP-20 |
| P2.4 | Config in `app-config.ts`: every variable in integration §6, files read and checked at start, `JAMII_CALLBACK_ALLOWED_IPS` required with `jamii` | S | api | To do | P2.3 | SP-03, SP-09 |
| P2.5 | `POST /api/v1/payments/callback` (both shapes, signature, replay, checksum, allowlist, own rate limit, the answers in integration §4.6) and `GET /pay/return` | M | api | To do | P1.3, P2.3 | SP-01…05, SP-17 |
| P2.6 | Cart and checkout: `/cart` routes, `POST /checkout` (Idempotency-Key) then G1, `POST /orders/:id/bill/retry`, buyer and seller order lists, order, events replay | M | api | To do | P1.2, P2.3 | Design §4, §5.2 |
| P2.7 | Payments: `GET /payments/channels`, `POST /orders/:id/payments` (push, card, QR), `GET /payments/:id`, `POST /payments/:id/check`, `POST /orders/:id/cancel`; push limits per order, number and buyer | M | api | To do | P1.3, P2.3 | Design §5.3; SP-07 |
| P2.8 | Real-time: `order.updated`, `payment.updated`, `delivery.updated`, `delivery.location`, `agent.invite` to `user:<id>` after commit; `@socket.io/redis-emitter` in the worker | M | api | To do | P2.6 | Design §7; SP-14. New dependency (MIT, free) |
| P2.9 | Worker jobs: `bill.issue`, `payment.timeout`, `payment.card-poll`, `order.payment-deadline`, `payments.reconcile`, `orders.auto-complete`, `delivery.locations-purge` | M | api | To do | P2.7, P2.8 | Design §7.4 |
| P2.10 | Deliveries and agents: shop agents routes, assign, collected, start, locations (batch, filters, Redis last point, throttled publish), handover, failed; handover code read for the buyer | M | api | To do | P1.4, P2.8 | Design §9; SP-15, SP-16 |
| P2.11 | Order life routes: ready, mark sent, seller cancel, received, problem; pushes and Activity for every new notification type in English and Swahili | M | api | To do | P1.5 | Design §12 |
| P2.12 | Admin routes: orders, payments queues (held, double, refund owed, unmatched callbacks), resolve, decide problem, record refund, unlock handover; audit rows | M | api | To do | P1.5 | SP-19 |
| P2.13 | Gateway stand-in for e2e (decrypts our requests, checks signature and checksum, answers like the gateway, calls back signed) and the suites: push success / failure / timeout, duplicate, forged, replayed, wrong amount, wrong merchant, unknown bill, card via G5, events received; the authz sweep and conformance rows for every new route; OpenAPI and `api:sync` | L | api | To do | P2.5–P2.12 | Design §15 |

**Exit P2:** unit and e2e green, including the forged and replayed callbacks; the spec synced; a
read of the API log after the e2e run shows nothing SP-11 forbids.

## P3 — App (ships over EAS Update)

| # | Task | Size | Layer | State | Depends | Notes |
|---|---|---|---|---|---|---|
| P3.1 | Cart: Add to cart and Buy now on Product, the cart in the Shops header, Cart screen grouped by shop with flags | M | mobile | To do | P2.6 | Design §13 |
| P3.2 | Checkout and Pay: delivery or pick-up, phone, channels from the API, push (*Check your phone*, countdown, send again, change), card (`Linking.openURL`, `jamiiair://pay/:id` back, *Confirming*), QR, the results | L | mobile | To do | P2.7 | Design §5.3; SP-17 |
| P3.3 | Real-time in the app: the new events on the existing socket, last `seq` per order, catch-up on reconnect, 5 s polling on the pay screen | M | mobile | To do | P2.8 | Design §7.3 |
| P3.4 | My orders and Order: timeline, shop, agent, handover code, I received it, Report a problem, Cancel while unpaid | M | mobile | To do | P2.11 | |
| P3.5 | My shop → Orders (ready, assign delivery or deliver myself, mark sent, cancel, buyer's code at pick-up, refund owed) and → Delivery agents | M | mobile | To do | P2.10, P2.11 | |
| P3.6 | Deliveries for agents: invites, list, a delivery (address, call, open in maps, collected, start trip, code, couldn't deliver) — without location sharing until P5 | M | mobile | To do | P2.10 | |
| P3.7 | Strings in English and Swahili; the new error codes; tests with a fake socket (paid, failed, timed out, reconnect) | S | mobile | To do | P3.1–P3.6 | |

**Exit P3:** mobile tests, lint and types green; every new screen in both languages.

## P4 — Portal

| # | Task | Size | Layer | State | Depends | Notes |
|---|---|---|---|---|---|---|
| P4.1 | *Shops → Orders*: list by state and flag; an order's page with items, people, timeline, bill, attempts (masked request and answer), callbacks, delivery | M | admin | To do | P2.12 | Design §14 |
| P4.2 | *Shops → Payments*: held, double paid, refund owed, unmatched callbacks; resolve, record refund, decide problem, unlock handover, each with a note | M | admin | To do | P2.12 | SP-19 |
| P4.3 | Dashboard tile *Payments waiting for review*; audit-log words for every new action | S | admin | To do | P4.2 | |

**Exit P4:** admin tests, lint and build green.

## P5 — Live location (a new native build)

| # | Task | Size | Layer | State | Depends | Notes |
|---|---|---|---|---|---|---|
| P5.1 | `expo-location` (foreground), the permission texts in both languages, *Start trip* sharing every 15 s / 50 m in batches, *Sharing your location* banner with Stop, screen kept awake | M | mobile | To do | P3.6 | Design §9.3; SP-15. Needs a new preview APK (EAS Build, free tier), not EAS Update |
| P5.2 | Buyer's order page: *seen … ago, about … km away*, Open in maps | S | mobile | To do | P5.1 | |

**Exit P5:** a preview APK with location; device check K6.g passes.

## P6 — UAT, the real gateway, review

| # | Task | Size | Layer | State | Depends | Notes |
|---|---|---|---|---|---|---|
| P6.1 | UAT with the **fake** provider: migrations over the tunnel, drift check, delta image, portal, EAS Update; device checks K6.c–K6.e and K6.h with fake payments | M | deploy | To do | P1–P4 | [Runbook](../../deploy/uat/README.md); shared host: delta image, no pruning |
| P6.2 | UAT with the **real** gateway: credentials and keys on the host, chrony checked, allowlist, the callback reaching the API; security checklist §6.1; one small real payment on the owner's phone, then each channel | M | deploy | Blocked | P0.2–P0.4, P6.1 | Security §6.1 |
| P6.3 | Deploy README: key and secret rotation runbook (SP-10), what to do if a key leaks (security §7) | S | docs · deploy | To do | P6.2 | |
| P6.4 | Security review of the built code, recorded like doc 09 | M | all | To do | P6.2 | Security §6.2 |
| P6.5 | Reconciliation: one full day of UAT payments against the gateway's statement, no unexplained difference | S | ops | To do | P6.2 | Production gate |

**Exit P6 (and K6):** device checks below done on UAT; production still waits for the owner (D-13).

## Device checks

These replace K6.c–K6.f in [kidili.md](kidili.md#device-checks).

- [ ] K6.c Cart across two shops on two phones' worth of sessions (kept after reinstalling); each shop checks out on its own; a price changed meanwhile is flagged
- [ ] K6.d Push on a real phone: approve → *Paid*; decline → *Didn't go through*, cart kept; no answer → timed out, *Send again* works; a second push after success is refused; one charge only
- [ ] K6.e Card: pay on the hosted page, come back to the app → *Paid*; pay and close the browser without coming back → the order is still paid within a minute
- [ ] K6.f QR: scan the order's QR with a wallet app → *Paid* in the app without touching it
- [ ] K6.g Seller adds an agent, assigns an order; the agent collects and starts the trip; the buyer sees *On the way*, the position updating and Open in maps; the buyer's code marks it delivered; *I received it* completes it
- [ ] K6.h Pick-up: *Ready for pick-up*, the seller enters the buyer's code at the shop
- [ ] K6.i Seller cancels a paid order → *Refund owed* for the buyer, seller and portal; the admin records the refund; audit-logged
- [ ] K6.j A problem raised; the admin decides; audit-logged
- [ ] K6.k An unpaid order is cancelled after 30 minutes and its stock comes back
