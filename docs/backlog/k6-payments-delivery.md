# Backlog — K6 cart, payments and delivery tracking

To-do list for paying in Shops and following the delivery, prepared on 2026-11-20 after the owner
chose the Jamii billing gateway (push payment and Visa / Mastercard, straight to the seller's Lipa
account: D-23, D-24). It breaks Increment K's **K6c**, **K6d** and **K6e** into tasks and adds
**K6f** delivery tracking. The stage rows in [Increment K](kidili.md) point here.

- **Integration (the wire format):** [10 Payment gateway integration](../10-payment-integration.md)
- **Design (cart, states, events, delivery):** [11 Payment, cart and delivery design](../11-payment-design.md)
- **Security (threats, controls SP-01…20):** [12 Payment security](../12-payment-security.md)

**Built so far:** P0 documents (2026-11-20), P1, the database (2026-11-20, Schema §30), P2, the
API and worker on the fake provider and a gateway stand-in (2026-11-23, integration §11), and P3,
the app (2026-11-23, App Flow 1.29, design §13 *As built*), and P4, the portal (2026-11-24, App Flow 1.30,
design §14 *As built*). The owner confirmed D-23 and P-1…P-7 on
2026-11-20. **On UAT since 2026-11-24 with the fake provider (P6.1):** database, API, worker, portal and
the app over EAS Update; the device checks below are next. The real gateway waits for Kidili's own
credentials (P0.2–P0.4, P6.2).

Columns as in [kidili.md](kidili.md#status): **To do → In progress → Review → Done**, plus
**Blocked**. Phases go through the layers in order (docs → database → backend → mobile → admin →
UAT); each phase ends at an exit gate. Sizes are S / M / L, not time. The fake payment provider means
phases P1–P4 do not wait for the gateway's credentials; only P6.2 does.

## P0 — Decisions, documents and the gateway team

| # | Task | Size | Layer | State | Depends | Notes |
|---|---|---|---|---|---|---|
| P0.1 | Owner confirms **D-23** (paid straight to the seller; no payouts) knowing the trade in design §2, and **P-1…P-7** (per-shop checkout, QR, agents as accounts, handover code, foreground location without a map, 30-minute stock hold, completion 3 days after delivery) | S | owner | Done | — | Design §2. Confirmed by the owner 2026-11-20, unchanged |
| P0.2 | Ask the gateway team for **Kidili's own** credentials: client id, secret, key id, channel id, ext system code, requested-by code, the gateway's public key; callback client id, secret, key id; card merchant code and API key | S | owner · ops | To do | P0.1 | Integration §6. Needed before production; until then D-25 |
| P0.3 | Make Kidili's **callback key pair** (RSA 3072) on the UAT host; give the gateway team the public key and its key id | S | ops | To do | P0.2 | SP-09, SP-10. Private key 0400, never in git. The tool is ready: `npm run payments:callback-key -- <dir> <kid>` (P2.4) |
| P0.4 | Gateway team answers **Q-G1…Q-G11**; record the answers in integration §10 | S | owner · ops | To do | P0.2 | Q-G1 (callback reachability) and Q-G2 (checksum) matter most |
| P0.5 | Rewrite BRS §8.14 (BR-SH-08, 12, 13, 14; new BR-SH-17 agents, 18 handover code, 19 live delivery tracking), TRD §19.4 and §19.2, Schema §20, App Flow §16.8, §16.9, §16.11 from the design | M | docs | Done | P0.1 | BRS 1.7, TRD 1.24, App Flow 1.28 (also §16.12), Schema §20; with P1 |
| P0.6 | Privacy notice: phone and address shared with the delivery agent, agent location shared with the buyer and kept 7 days. Seller rules: refunds are the seller's to make | S | docs · owner | Done | P0.1 | SP-15. Wording in design §17 for the owner; Privacy Policy row E12; the app's strings are P3.8. Approved by the owner 2026-12-02; checkout says who gets the name, phone and address |
| P0.7 | Release tracker: C5 and D6 answered by D-24; new rows for the credentials, callback reachability, NTP on the hosts, HTTPS on the gateway (AR-1), card merchant account | S | docs | Done | P0.1 | D6, D7 (card merchant, fees), E12 (privacy), E13 (callback reachability), E14 (NTP, HTTPS); C5 was already answered; [08](../08-release-readiness-tracker.md) |

**Exit P0:** the owner has confirmed (or changed) D-23 and P-1…P-7; the documents say what will be
built; the credentials and answers are asked for.

## P1 — Database (Schema "Changes in version" per migration)

| # | Task | Size | Layer | State | Depends | Notes |
|---|---|---|---|---|---|---|
| P1.1 | Migration `k_orders_enums`: the new `notification_type` and `moderation_action_type` values (new enums went into `k_orders` with their tables) | S | db | Done | P0.5 | Schema §30 |
| P1.2 | `k_orders`: `cart_items`, `orders` (number from 1001), `order_items`, `order_events`. Procedures: `fn_get_cart`, `fn_set_cart_item`, `fn_clear_cart_shop`, `fn_place_order` (stock reserved; an earlier unpaid order of the shop replaced), `fn_cancel_unpaid_order`, `fn_get_order`, `fn_get_orders`, `fn_get_order_events` | M | db | Done | P1.1 | SP-06, SP-08; flags per line (design §4.1) |
| P1.3 | `k_orders`: `payment_bills`, `payment_attempts`, `payment_results` (designed as `payment_callbacks`; holds G5 answers too). Procedures: `fn_get_bill_to_issue`, `fn_record_bill_issued`, `fn_record_bill_failed`, `fn_retry_bill`, `fn_start_payment_attempt` (one live attempt, 5 pushes, refusals), `fn_record_attempt_sent` / `_failed`, `fn_expire_payment_attempt`, `fn_expire_unpaid_order`, `fn_apply_payment_result` (callback and G5 in one; late, double, HELD), `fn_get_payment_attempt`, `fn_get_attempt_context`, `fn_list_payment_work` | L | db | Done | P1.2 | Design §6.2–§6.4; SP-04, SP-05 |
| P1.4 | `k_orders`: `shop_agents`, `deliveries`, `delivery_locations`. Procedures: `fn_invite_shop_agent`, `fn_answer_agent_invite`, `fn_remove_shop_agent`, `fn_get_shop_agents`, `fn_get_my_agent_shops`, `fn_assign_delivery`, `fn_delivery_collected`, `fn_seller_mark_sent`, `fn_delivery_start`, `fn_add_delivery_locations`, `fn_get_delivery_location`, `fn_delivery_handover` (tries, lock), `fn_seller_unlock_handover`, `fn_delivery_failed`, `fn_get_my_deliveries`, `fn_maint_purge_delivery_locations` | M | db | Done | P1.2 | Design §9; SP-15, SP-16 |
| P1.5 | Order life after payment: `fn_seller_mark_ready`, `fn_seller_cancel_paid_order` (REFUND_OWED), `fn_confirm_received`, `fn_raise_order_problem`, `fn_maint_auto_complete_orders`, `fn_get_handover_code`; admin `fn_admin_list_orders`, `fn_admin_get_order`, `fn_admin_get_order_locations` (audited), `fn_admin_list_payments`, `fn_admin_list_payment_results`, `fn_admin_resolve_payment`, `fn_admin_decide_order_problem`, `fn_admin_record_refund`, `fn_admin_unlock_handover` | M | db | Done | P1.3, P1.4 | SP-19 |
| P1.6 | Database tests `orders.db-spec.ts` (21): cart flags, checkout and its refusals, stock held / taken / released, callbacks once, held on amount and merchant (and missing ones), late success with and without stock, double payment, two racing callbacks on two connections, QR, card via G5, timeouts, agents, the whole delivery with location filtering, handover lock and pick-up, refunds, problems, auto-complete, purge, who sees what. `k_orders_fixes` from what they found. All 255 db tests, 84 unit, 124 e2e and the drift check (249 functions) green | M | db | Done | P1.2–P1.5 | Design §15 |

**Exit P1:** db tests and the drift check green; Schema has a "Changes in version" section for each
migration; §20's draft rows for cart to ledger are gone.

## P2 — Backend

| # | Task | Size | Layer | State | Depends | Notes |
|---|---|---|---|---|---|---|
| P2.1 | `infrastructure/payments/jamii-envelope.ts`: build and open packets, signature, canonical-JSON checksum (integration §3). Fixtures made with the ordering platform's PHP (test keys only) so packets open both ways | M | api | Done | — | 2026-11-23. Opens the ordering platform's own PHP packet (fixture) and PHP opens ours (`ORDERING_BACKEND_DIR`); `scripts/payments/php-envelope.php` |
| P2.2 | `PaymentProvider` interface, typed errors, `FakePaymentProvider` (outcome by test numbers …0000–…0003, any other number paid, since 2026-11-24; test-only callback path refused in production) | S | api | Done | P2.1 | 2026-11-23. Fake rules in integration §11; also `off` (no payments, the production default) |
| P2.3 | `JamiiGatewayProvider`: G1, G2, G3, G4 (token in Redis, one retry on 401), G5; 15 s timeouts; circuit breaker; masked request logs | M | api | Done | P2.2 | 2026-11-23. `jamii-gateway.provider.spec.ts` against the stand-in (10 tests) |
| P2.4 | Config in `app-config.ts`: every variable in integration §6, files read and checked at start, `JAMII_CALLBACK_ALLOWED_IPS` required with `jamii` | S | api | Done | P2.3 | 2026-11-23. Plus `PAYMENT_CHANNELS`, `FAKE_PAYMENT_DELAY_MS`, `JAMII_STATUS_QUERY_ALL_CHANNELS`, a previous callback key for rotation; `npm run payments:callback-key` makes our key pair (for P0.3) |
| P2.5 | `POST /api/v1/payments/callback` (both shapes, signature, replay, checksum, allowlist, own rate limit, the answers in integration §4.6) and `GET /pay/return` | M | api | Done | P1.3, P2.3 | 2026-11-23. The return page is `/api/v1/pay/return` |
| P2.6 | Cart and checkout: `/cart` routes, `POST /checkout` (Idempotency-Key) then G1, `POST /orders/:id/bill/retry`, buyer and seller order lists, order, events replay | M | api | Done | P1.2, P2.3 | 2026-11-23 |
| P2.7 | Payments: `GET /payments/channels`, `POST /orders/:id/payments` (push, card, QR), `GET /payments/:id`, `POST /payments/:id/check`, `POST /orders/:id/cancel`; push limits per order, number and buyer | M | api | Done | P1.3, P2.3 | 2026-11-23. 10 pushes per number and 20 starts per buyer an hour in Redis |
| P2.8 | Real-time: `order.updated`, `payment.updated`, `delivery.updated`, `delivery.location`, `agent.invite` to `user:<id>` after commit; `@socket.io/redis-emitter` in the worker | M | api | Done | P2.6 | 2026-11-23. `@socket.io/redis-emitter` 5.1.0 in the API and the worker; `delivery.updated` carries `agentId` |
| P2.9 | Worker jobs: `bill.issue`, `payment.timeout`, `payment.card-poll`, `order.payment-deadline`, `payments.reconcile`, `orders.auto-complete`, `delivery.locations-purge` | M | api | Done | P2.7, P2.8 | 2026-11-23. One 20 s sweep for the first four (design §7.4 *As built*); migration `k_payments_reconcile` |
| P2.10 | Deliveries and agents: shop agents routes, assign, collected, start, locations (batch, filters, Redis last point, throttled publish), handover, failed; handover code read for the buyer | M | api | Done | P1.4, P2.8 | 2026-11-23. Also `GET /orders/:id/location` with the distance from the pin |
| P2.11 | Order life routes: ready, mark sent, seller cancel, received, problem; pushes and Activity for every new notification type in English and Swahili — `fn_get_notifications` and `fn_get_push_payload` learn `notifications.order_id` | M | api | Done | P1.5 | 2026-11-23. Migration `k_orders_notifications`; the Swahili push text is a draft for the owner's review (Release tracker E8) |
| P2.12 | Admin routes: orders, payments queues (held, double, refund owed, unmatched callbacks), resolve, decide problem, record refund, unlock handover; audit rows | M | api | Done | P1.5 | 2026-11-23. Also `GET /admin/payment-results` and `POST /admin/orders/:id/locations` |
| P2.13 | Gateway stand-in for e2e (decrypts our requests, checks signature and checksum, answers like the gateway, calls back signed) and the suites: push success / failure / timeout, duplicate, forged, replayed, wrong amount, wrong merchant, unknown bill, card via G5, events received; the authz sweep and conformance rows for every new route; OpenAPI and `api:sync` | L | api | Done | P2.5–P2.12 | 2026-11-23. `test/gateway-stand-in.ts`; `orders.e2e-spec.ts` (4, fake) and `payments-gateway.e2e-spec.ts` (5, real adapter) |

**Exit P2:** unit and e2e green, including the forged and replayed callbacks; the spec synced; a
read of the API log after the e2e run shows nothing SP-11 forbids.

## P3 — App (ships over EAS Update)

| # | Task | Size | Layer | State | Depends | Notes |
|---|---|---|---|---|---|---|
| P3.1 | Cart: Add to cart and Buy now on Product, the cart in the Shops header, Cart screen grouped by shop with flags | M | mobile | Done | P2.6 | 2026-11-23. A quantity stepper on Product; the cart icon with its count beside the Shops search and on Product (`CartButton`); `/cart` with *Price changed* (**Use the new price**), *Only n left*, *Out of stock*, *No longer on sale* and each shop's Checkout held until seen to. No **+** on the Shops cards: a card has no option ids |
| P3.2 | Checkout and Pay: delivery or pick-up, phone, channels from the API, push (*Check your phone*, countdown, send again, change), card (`Linking.openURL`, `jamiiair://pay/:id` back, *Confirming*), QR, the results | L | mobile | Done | P2.7 | 2026-11-23. `/checkout/[sellerId]` (Idempotency-Key, a new one when anything changes; the phone, address and channel remembered on the phone, forgotten on sign-out) → `/order/[id]/pay` (bill not ready → *Getting your payment ready…*, then starts the chosen payment once); `/pay/[id]` is the card page's way back. The QR is drawn with `qrcode` 1.5.4 (MIT, pure JS) on `react-native-svg`. No delivery pin yet: it needs `expo-location` (P5) |
| P3.3 | Real-time in the app: the new events on the existing socket, last `seq` per order, catch-up on reconnect, 5 s polling on the pay screen | M | mobile | Done | P2.8 | 2026-11-23. `src/orders/live.ts` on the chat socket: old events (seq at or below the last one) ignored; on reconnect every order on screen asks `events?after=`; an attempt never moves back from settled to waiting |
| P3.4 | My orders and Order: timeline, shop, agent, handover code, I received it, Report a problem, Cancel while unpaid | M | mobile | Done | P2.11 | 2026-11-23. `/orders` (profile menu) and `/order/[id]`, one page for buyer, seller and agent by `myRole`; Activity rows and pushes for the 13 order notifications open the order (an agent invitation opens Deliveries) |
| P3.5 | My shop → Orders (ready, assign delivery or deliver myself, mark sent, cancel, buyer's code at pick-up, refund owed) and → Delivery agents | M | mobile | Done | P2.10, P2.11 | 2026-11-23. `/shop-orders` (To do · On the way · Done · Cancelled & problems) and `/shop-agents`; My shop shows how many orders wait. Also **Unlock handover**, and the agent's buttons when the seller delivers it |
| P3.6 | Deliveries for agents: invites, list, a delivery (address, call, open in maps, collected, start trip, code, couldn't deliver) — without location sharing until P5 | M | mobile | Done | P2.10 | 2026-11-23. `/deliveries` in the profile menu for anyone with a shop's invitation or work; *Open in maps* is a `geo:` link (Apple Maps on iOS) |
| P3.7 | Strings in English and Swahili; the new error codes; tests with a fake socket (paid, failed, timed out, reconnect) | S | mobile | Done | P3.1–P3.6 | 2026-11-23. `orders.test.tsx` (21): cart, checkout, push paid / declined / timed out, reconnect catch-up, the 5 s check without a socket, bill not ready, card, the way back, QR, the order pages, the seller's assign and pick-up code, agents, the agent's handover. The Swahili is a draft for the owner's review (Release tracker E8) |
| P3.8 | Apply to sell and My shop since D-23: seller rule *paid* reworded and a new rule *refund* (design §17); *Getting paid* no longer promises payouts to the mobile-money number (the money goes to the Lipa account) | S | mobile | Done | P0.6 | 2026-11-23. Rules as design §17. Apply to sell still asks for a mobile-money number (BR-SH-02, the API needs it) but no longer says Kidili pays out to it; whether to keep asking is the owner's call |

**Exit P3:** mobile tests, lint and types green; every new screen in both languages. ✅ 2026-11-23.

## P4 — Portal

| # | Task | Size | Layer | State | Depends | Notes |
|---|---|---|---|---|---|---|
| P4.1 | *Shops → Orders*: list by state and flag; an order's page with items, people, timeline, bill, attempts (masked request and answer), callbacks, delivery | M | admin | Done | P2.12 | 2026-11-24. `/orders` (search, state, flag) and `/orders/:id`; the location trail shown only after a problem, after a confirmation (audited) |
| P4.2 | *Shops → Payments*: held, double paid, refund owed, unmatched callbacks; resolve, record refund, decide problem, unlock handover, each with a note | M | admin | Done | P2.12 | 2026-11-24. `/payments` queues (Held first, Paid twice, Refund owed, Unmatched callbacks, All); the four actions are on the order's page, each through the note dialog |
| P4.3 | Dashboard tile *Payments waiting for review*; audit-log words for every new action | S | admin | Done | P4.2 | 2026-11-24. The tile counts held payments, with refunds owed and unmatched callbacks under it; the sidebar's Payments shows the held count. Words for the four money actions and `ORDER_LOCATIONS_VIEWED` (which links to the order). Tests: admin 128 (new `Orders.test.tsx`, 7), lint, build |
| P4.4 | The audit log names the target of order, product, room, room-post, story and message actions: `fn_admin_list_audit` only knows comment, post, user and report targets, so these come out without one (found in P4; the gap is older than K6) | S | db · api · admin | To do | — | A migration replacing the function, the drift check, the portal's `targetPath`. Until then each order's *Admin history* shows its money actions |

**Exit P4:** admin tests, lint and build green. ✅ 2026-11-24 (P4.4 is a follow-up, not part of the gate).

## P5 — Live location (a new native build)

| # | Task | Size | Layer | State | Depends | Notes |
|---|---|---|---|---|---|---|
| P5.1 | `expo-location` (foreground), the permission texts in both languages, *Start trip* sharing every 15 s / 50 m in batches, *Sharing your location* banner with Stop, screen kept awake | M | mobile | To do | P3.6 | Design §9.3; SP-15. Needs a new preview APK (EAS Build, free tier), not EAS Update |
| P5.2 | Buyer's order page: *seen … ago, about … km away*, Open in maps | S | mobile | To do | P5.1 | |

**Exit P5:** a preview APK with location; device check K6.g passes.

## P6 — UAT, the real gateway, review

| # | Task | Size | Layer | State | Depends | Notes |
|---|---|---|---|---|---|---|
| P6.1 | UAT with the **fake** provider: migrations over the tunnel, drift check, delta image, portal, EAS Update; device checks K6.c–K6.e and K6.h with fake payments | M | deploy | In progress | P1–P4 | [Runbook](../../deploy/uat/README.md); shared host: delta image, no pruning. **Deployed 2026-11-24:** database dumped first, 5 migrations, drift check 249 functions, delta image (935 KB, rollback `uat-prev-20261124`), `PAYMENTS_PROVIDER=fake` in compose, portal, EAS Update [65324e02](https://expo.dev/accounts/bmachumu/projects/jamii-air/updates/65324e02-f873-4836-a35b-86870d37c0da). **First device run 2026-11-24:** orders #1001 and #1002 were held, because the tester's own number ends in 3 (the fake's *wrong amount*) and the app paid without showing the bill. Fixed: the fake gives test outcomes only to numbers ending 0000–0003, and Pay shows the bill and waits for **Pay** (App Flow 1.31); on UAT the same day (`dist` delta, rollback `uat-prev-20261124b`, EAS Update [b5210e8e](https://expo.dev/accounts/bmachumu/projects/jamii-air/updates/b5210e8e-faf4-4c8f-abfb-a68b0fc03c84)). Left: device checks K6.c–K6.k with fake payments (number ending 0000 refused, 0001 fails, 0002 no answer, 0003 wrong amount, any other paid) |
| P6.2 | UAT with the **real** gateway: credentials and keys on the host, chrony checked, allowlist, the callback reaching the API; security checklist §6.1; one small real payment on the owner's phone, then each channel | M | deploy | Blocked | P0.2–P0.4, P6.1 | Security §6.1 |
| P6.3 | Deploy README: key and secret rotation runbook (SP-10), what to do if a key leaks (security §7) | S | docs · deploy | To do | P6.2 | |
| P6.4 | Security review of the built code, recorded like doc 09 | M | all | To do | P6.2 | Security §6.2 |
| P6.5 | Reconciliation: one full day of UAT payments against the gateway's statement, no unexplained difference | S | ops | To do | P6.2 | Production gate |

## P7 — Payment review (2026-12-01)

The owner ordered on UAT with Mixx by Yas and got no prompt, and could not see any payment list. Review:
[13 Payment review](../13-payment-review.md).

| # | Task | Size | Layer | State | Depends | Notes |
|---|---|---|---|---|---|---|
| P7.1 | Review payments end to end; record the faults, the blockers and the go-live steps | M | docs | Done | — | 2026-12-01. Doc 13: 15 faults (7 high), all fixed below |
| P7.2 | HELD guards, cancel guard, stuck attempts, abandoned card pages; `fn_get_payments` | M | db | UAT | — | Migration `k_payments_review` (functions only), db 260, drift 254 |
| P7.3 | Unanswered pushes are waited for, a breaker per host, callback limit, `GET /payments`, production base URLs as defaults | M | api | UAT | P7.2 | Unit 117, e2e 137; Mixx callback → WebSocket proved through the real adapter |
| P7.4 | Payments and Payments received; the pay screen resumes; *I've paid* on push; honest test mode | M | mobile | UAT | P7.3 | `/payments`, `/shop-payments`; app 435. Swahili reviewed 2026-12-02 (seven wordings changed), still for a native speaker (E8). Needs P7.3 on UAT before the EAS Update |
| P7.5 | Compose passes every gateway setting and mounts `/home/jamii-air/secrets`; `.env.example` | S | deploy | UAT | — | On UAT 2026-12-02 |
| P7.8 | From the ordering project (owner, 2026-12-01): `/bills/status` (G7), the callback fields it also reads, a numeric channel id | M | api | UAT | — | Integration §4.5a, doc 13 F13–F15 and §4.1. Credentials: P7.7, D-25 |
| P7.6 | Deploy P7 to UAT, then device checks K6.l–K6.n | S | deploy | UAT | P7.2–P7.5 | 2026-12-02, `1692be4`, EAS Update 0be93ef9; device checks next (K6.n only applies on the fake) |
| P7.7 | Real prompts on UAT with the ordering platform's credentials (D-25): `PAYMENTS_PROVIDER=jamii`, one small real payment (P6.2) | M | owner · ops | Done | P7.6 | Switched 2026-12-02; no unpaid fake orders existed. Next: the first real TSh 1,000 order, watching the callback and its source address; then `JAMII_STATUS_QUERY_ALL_CHANNELS` (O1). Doc 13 §4.2 |
| P7.10 | Buyers stuck on *A payment is already waiting on your phone* (owner, 2026-12-02): the same checkout again returns the unpaid order so the prompt can be sent again; **Send again** after 15 s, not 60 s | S | db · api · mobile | UAT | P7.7 | Design §5.2, §5.3. Migration `k_payment_resend` (functions only); db orders 24, e2e 13, app orders 28. On UAT 2026-12-02 (`16e5046`, EAS Update 2551e3bc) |
| P7.9 | Payment settings in the portal (owner, 2026-12-02): callback addresses, refused-callback list with Allow, gateway and PIN waits; G7 reads production's camelCase (F16) | M | db · api · portal | UAT | P7.7 | Schema §33, App Flow §15.10, doc 13 §6. db 24 (admin, authz), e2e 9 (payments), portal 136. On UAT 2026-12-02 (`460e2e9`: migration `k_payment_settings`, drift 256, portal bundle with *Payment settings*) |

## P8 — Receipts, sales summary and transactions (owner, 2026-12-02)

The owner: *a buyer should have a page for payment history and delivery status, and print a receipt
from an order or payment; a merchant should have a summary per day and by date, and a transaction list
showing every payment or order as it is placed, their own only, with the buyer's name.* Answers the
same day: the receipt is a page in the app with **Share** and **Download** (a PDF); unpaid orders show
to the seller as *Waiting for payment*; build now. Payments and My orders already existed (P3, P7).

| # | Task | Size | Layer | State | Depends | Notes |
|---|---|---|---|---|---|---|
| P8.1 | `fn_get_orders` takes days and returns how each order was paid; `fn_get_shop_summary` | S | db | UAT | — | Schema §34, migration `k_shop_sales` (functions only); db orders 28. On UAT 2026-12-03 |
| P8.2 | `GET /me/sales`; `/orders?from=&to=`; receipt PDF behind a signed 10-minute link; the seller hears a new order | M | api | UAT | P8.1 | TRD §19.4. PDF drawn in-house (no new dependency). Unit 8 (receipts), e2e orders 5, unit 125, db 265 |
| P8.3 | Receipt page (Download PDF, Share); delivery state on My orders; buyer names for sellers; My shop → **Sales summary** and **Transactions** | M | mobile | UAT | P8.2 | App Flow §16.14. Ships over EAS Update (no native module); app 442. Swahili drafts for E8 |
| P8.4 | Deploy to UAT (migration `k_shop_sales`, delta image), then the EAS Update | S | deploy | Done | P8.1–P8.3 | 2026-12-03, on the owner's go: dump, migration over the tunnel (drift 257), dist delta (rollback `uat-prev-20261203`), then EAS Update [33e7584c](https://expo.dev/accounts/bmachumu/projects/jamii-air/updates/33e7584c-dfb0-412d-b57a-da678cf75e88). Device checks K6.o–K6.r next |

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
- [ ] K6.l ☰ → Payments lists every payment, filters, shows the receipt; My shop → Payments received shows the buyer's payment without refreshing
- [ ] K6.m Close the app while a payment waits, open the order, **Pay**: it carries on with that payment
- [ ] K6.n Test mode says nothing is sent to the phone
- [ ] K6.k An unpaid order is cancelled after 30 minutes and its stock comes back
- [ ] K6.o A paid order → **Receipt**: the facts match the order; **Download PDF** saves the PDF from the browser and it opens; **Share** sends readable text to WhatsApp; the same for the seller, without the payer's number
- [ ] K6.p My orders shows where a delivery is (*Paid · No delivery agent yet*, *On the way · Collected from the shop*)
- [ ] K6.q The seller's **Transactions** shows a new order before it is paid, with the buyer's name, and it turns *Paid · Paid with …* without refreshing; one day, and back to all days
- [ ] K6.r **Sales summary**: Today, 7 days, This month and Pick dates agree with Transactions; a day opens that day's transactions
