# Kidili — Cart, payment and delivery tracking design

| | |
|---|---|
| **Version** | 1.7 (2026-12-02: §17 approved by the owner, the notice in Swahili, where each part is shown) · 1.6 (2026-12-01: §5.3, §5.5, §7.4, §8.3 from 13 Payment review) · 1.5 (2026-11-24: §13 the pay screen shows the bill and waits for **Pay**; Checkout no longer chooses the channel) · 1.4 (2026-11-24: the portal built (tracker P4): §14 *As built*) · 1.3 (2026-11-23: the app built (tracker P3): §13 *As built*) · 1.2 (2026-11-23: the API built (tracker P2): §5.3 return page path, §7.2 `delivery.updated` carries the agent's id, §7.4 the jobs as one sweep, §8.3 the endpoints as built) · 1.1 (2026-11-20: P-1…P-7 and D-23 confirmed by the owner; §17 privacy notice and seller rules) · 1.0 (2026-11-20: first version; nothing built yet) |
| **Status** | Agreed with the owner 2026-11-20; being built (tracker P1 onwards). |
| **Covers** | K6c cart and orders, K6d payments (now unblocked), the new K6f delivery tracking, and the portal part of K6e |
| **Reads with** | [10 Payment gateway integration](10-payment-integration.md) · [12 Payment security](12-payment-security.md) · [Tracker](backlog/k6-payments-delivery.md) · BRS §8.14 (BR-SH) · TRD §19.2, §19.4 · Schema §20, §28, §29 · App Flow §16.8, §16.9 |

---

## 1. Scope

What a buyer, a seller, a delivery agent and an admin can do once this is built:

1. **Cart.** Keep products across sessions, grouped by shop; prices and stock re-checked.
2. **Checkout.** One shop's items become one order; the order gets a bill from the Jamii gateway.
3. **Pay.** By a PIN prompt on the phone (M-Pesa, Mixx by Yas, Airtel Money, HaloPesa, Azam Pesa,
   T-Pesa, Jamii Wallet) or by Visa / Mastercard, straight into the seller's Lipa account. A QR
   to scan is offered too.
4. **Track the payment live.** The pay screen moves on its own from *Check your phone* to *Paid* or
   *Didn't go through*, over the existing real-time connection, with polling as the fallback.
5. **Track the delivery live.** The seller hands the parcel to a delivery agent (or delivers it
   themselves); the buyer sees it picked up, on the way with the agent's last position, and
   delivered when they give the agent their handover code.
6. **Close or complain.** The buyer confirms receipt or raises a problem; the portal sees every
   order, payment, callback and delivery.

Not in scope here: commission (D-22 stays "none"), refunds through the gateway (no refund call is
known, Q-G8), third-party courier companies, an in-app map (§9.6), background location (§9.5).

## 2. Decisions

| # | Decision | Who, when | Replaces |
|---|---|---|---|
| **D-23** | **Buyers pay straight into the seller's Lipa merchant account** through the Jamii billing gateway. Kidili never holds buyers' money and makes **no payouts**. | Owner, 2026-11-20; trade below confirmed 2026-11-20 | **D-20** (Kidili pays the seller after delivery) and the payout half of BR-SH-12; the "legal advice on holding buyers' money" item is no longer needed |
| **D-24** | **Payment channels for now: push payment** (mobile money and Jamii wallets) **and card** (Visa / Mastercard, hosted page). The provider is the **Jamii billing gateway** the ordering platform uses. | Owner, 2026-11-20 | **D-21** (provider pending) and **D-16** (mobile money only) |
| P-1 | **Checkout is per shop.** The cart stays grouped by shop; each shop has its own **Checkout**. | Engineer; confirmed by owner 2026-11-20 | BR-SH-07 still holds ("one order per shop"); it only stops a single tap paying two shops |
| P-2 | **QR** (scan `QrPayload` with any banking or wallet app) is shown as a secondary way to pay, at no extra cost. | Engineer; confirmed by owner 2026-11-20 | — |
| P-3 | **A delivery agent is a Kidili account** the seller adds to their shop; the seller can also deliver themselves. | Engineer; confirmed by owner 2026-11-20 | New BR-SH-17 |
| P-4 | **The buyer gives a 4-digit handover code** to the agent (or to the seller at pick-up) to mark the order delivered. | Engineer; confirmed by owner 2026-11-20 | New BR-SH-18 |
| P-5 | **Live location in the first version: foreground only, no in-app map** — the buyer sees how long ago and how far away, and an *Open in maps* link. Background tracking and a map come later. | Engineer; confirmed by owner 2026-11-20 | — |
| P-6 | An unpaid order holds its stock for **30 minutes** (a setting), then is cancelled. | Engineer; confirmed by owner 2026-11-20 | — |
| P-7 | An order **completes 3 days after delivery** with no problem raised (Q-K3's 3 days, now counted from delivery and only closing the order, since there is no payout). | Engineer; confirmed by owner 2026-11-20 | Q-K3's trigger |

**What D-23 costs the buyer.** With Kidili holding the money until delivery (D-20), a buyer whose
order never came got their money back from Kidili. Now the seller has the money as soon as the buyer
pays. What protects the buyer instead: every seller is a Lipa merchant whose identity Lipa checked
and an admin approved (K6a, K6a.2); the delivery handover code; problems raised in the app go to the
seller and the portal; and an admin can suspend a shop. A refund is the seller's to make (§10). The
owner confirmed this trade on 2026-11-20 (tracker P0.1).

## 3. Who does what

| Actor | Can |
|---|---|
| **Buyer** (any active account) | Keep a cart, check out, pay, cancel an unpaid order, follow payment and delivery, give the handover code, confirm receipt, raise a problem |
| **Seller** (approved, not suspended) | See their shop's orders, mark *Ready for pick-up*, assign an agent or deliver themselves, cancel a paid order with a reason (then refund the buyer), add and remove agents, take the handover code at pick-up |
| **Delivery agent** (an account a seller added and who accepted) | See deliveries assigned to them, mark collected, start the trip, share location while on the way, enter the handover code, report *Couldn't deliver* |
| **Admin** (portal) | See orders, payments, callbacks and deliveries; resolve a held payment; decide a problem; record a refund; suspend a shop. Every money action is audit-logged |
| **System** (API and worker) | Issue bills, start pushes and card checkouts, apply callbacks, time out, re-query the gateway, cancel unpaid orders, complete delivered orders, purge old locations |

## 4. Cart

### 4.1 Rules

- One row per (buyer, product option), quantity 1–99, **kept on the server** (`cart_items`), so it
  follows the buyer across phones and survives reinstalling the app.
- Adding needs the product **on sale** (`fn__product_on_sale`, Schema §28) and the option not
  removed; a buyer cannot add their own shop's products.
- At most 50 lines per cart (a setting).
- Reading the cart (`fn_get_cart`) returns, per shop: the lines with the **current** price, stock
  left, and a flag per line when something changed since it was added — price changed, fewer left
  than wanted, out of stock, no longer on sale, shop suspended. Nothing is changed silently; the
  buyer sees the flag and the totals use current prices.
- The shop's delivery fee and whether pick-up is allowed come from `sellers` and the products
  (pick-up is offered when every product in the group allows it).

### 4.2 Endpoints

| Method | Path | Notes |
|---|---|---|
| `GET` | `/cart` | Grouped by shop, with flags and totals |
| `PUT` | `/cart/items/:optionId` | `{ quantity }`; 0 removes. Idempotent by nature |
| `DELETE` | `/cart/items/:optionId` | |
| `DELETE` | `/cart?sellerId=` | Empty one shop's group (after paying, the API does this itself) |

### 4.3 Why checkout is per shop (P-1)

A bill pays exactly one merchant (integration §1). Paying two shops therefore always means two
bills and two approvals on the phone. Doing both behind one **Pay** button gives the buyer two PIN
prompts in a row and a half-paid checkout when the second fails. Per-shop checkout keeps one order,
one bill, one prompt, and one clear result. A buyer with two shops in the cart checks out twice.

## 5. Checkout and paying

### 5.1 The whole flow

```
Buyer app                       Kidili API / DB                      Jamii gateway
---------                       ---------------                      -------------
Checkout (shop S) ──POST /checkout──▶ fn_place_order
                                      order AWAITING_PAYMENT,
                                      stock reserved, bill PENDING
                                      ──── G1 create-or-update ───────▶ bill
                                      ◀─── Data.jamiiSrvBillRef, QrPayload
                                      bill ISSUED
◀── order + bill ready ──────────────
Pay with M-Pesa 0754… ──POST /orders/:id/payments──▶ fn_start_payment_attempt
                                      attempt CREATED (row before the call)
                                      ──── G3 push-request-other-fsp ─▶ prompt to phone
                                      attempt SENT
◀── attempt SENT ─────────────────────
"Check your phone" (listens on the socket, polls every 5 s)
                                                                       buyer enters PIN
                                      ◀─── G6 callback (encrypted, signed)
                                      fn_apply_payment_result
                                      attempt SUCCEEDED, bill PAID,
                                      order PAID, stock taken, cart group emptied
◀── socket: payment.updated / order.updated
"Paid" → order page
```

### 5.2 Placing the order — `POST /checkout`

Body: `sellerId`, `fulfilment` (`DELIVERY` or `PICKUP`), `address` (for delivery: text, region,
landmark, optional pin), `phone` (for the agent to call), optional `note`. Header
`Idempotency-Key` (the existing `common/idempotency`): the same key returns the same order.

`fn_place_order` (one transaction, locks the buyer's cart rows and the options):

1. Takes the buyer's cart lines for that shop. Refuses if empty, if any line is flagged (the app
   must show the change first: `CART_CHANGED`, with the lines), or if the shop is suspended.
2. Reserves stock: `product_options.reserved += quantity` where `stock - reserved >= quantity`,
   else `OUT_OF_STOCK` naming the line. (`reserved` exists since K6b for exactly this.)
3. Writes `orders` (AWAITING_PAYMENT, `payment_due_at = now() + 30 min`), `order_items` with
   **frozen** names, option labels, prices and cover photo, and an `order_events` row.
4. Writes `payment_bills` (PENDING, reference `KDL-<number>`, amount = total, merchant code = the
   seller's Lipa code; refuses with `SHOP_CANNOT_TAKE_PAYMENT` if the seller has no Lipa code).

**Checking out the same shop again.** An earlier unpaid order of that shop is cancelled
(`REPLACED`). While a push for it may still be on the phone, the *same* checkout (items, prices,
delivery or pick-up, phone, address, note) returns that order instead (`replayed`), and the app opens
its pay screen to **Send again**; a different checkout still replaces it, and a late approval of the
old prompt is settled (§6.3). Until 2026-12-02 this was refused with `PAYMENT_IN_PROGRESS`, which
left buyers stuck when the prompt never arrived.

After commit the API calls **G1**. On success `fn_record_bill_issued` stores the gateway reference,
QR and ISSUED. On failure the bill stays PENDING with the error; a worker job retries with backoff
until the deadline, and the buyer sees *Getting your payment ready…* (the app receives
`order.updated` when the bill is ready). `POST /orders/:id/bill/retry` lets the app ask again.

The cart lines stay in the cart until the order is **paid** (BR-SH-09: a failed payment keeps the
cart).

### 5.3 Starting a payment — `POST /orders/:id/payments`

Body: `channel` (integration §5), `msisdn` for push (defaults to the order's phone),
`returnUrl` is not sent by the app (the API builds it). Header `Idempotency-Key`.

`fn_start_payment_attempt` (locks the order and the bill):

- Refuses unless the order is AWAITING_PAYMENT and the bill ISSUED (`PAYMENT_NOT_READY`).
- Refuses when a SUCCEEDED attempt exists (`ALREADY_PAID`).
- **One live attempt at a time:** an attempt still SENT and less than 15 s old makes the new one
  wait (`PAYMENT_IN_PROGRESS`, with the seconds left). An older SENT one is marked SUPERSEDED (it can
  still be settled by a late callback, §6.3). 15 s, not 60 s (2026-12-02): on Tanzanian networks a
  prompt often never reaches the phone, so the buyer must be able to send it again quickly; a
  second approval is not lost money (`DOUBLE_PAID` + `REFUND_OWED`, §6.4).
- Push limits: at most 5 pushes per order and 10 per phone number per hour (security doc SP-07).
- Writes the attempt (CREATED) with its idempotency key **before** the gateway is called.

Then the API calls the gateway:

| Channel | Call | Then |
|---|---|---|
| Push (G2 / G3) | The prompt is sent | `SENT`, `expires_at = now() + 3 min`; app shows *Check your phone* |
| Card (G4) | Token, then checkout session | `SENT`; the API answers with `redirectUrl`; the app opens it in the phone's browser |
| QR | No call | The app shows the QR from the bill and *Waiting for your payment*; any callback for the bill settles it |

A refused call (`Status ≠ 0`, no connection) marks the attempt FAILED with the gateway's message,
which the app shows (for example "Invalid MSISDN format"). A push the gateway did not answer (a timeout, a
5xx) is **not** failed: the prompt may be on the phone, so it is SENT and waited for.

**Card return.** The `eco_returnUrl` is Kidili's own page, `GET /api/v1/pay/return?a=<attemptId>`: a
small HTML page (no data in it) that says *Back to Kidili* and opens `jamiiair://pay/<attemptId>`.
The app then calls `POST /payments/:id/check` (the API asks G5 and applies a paid answer). The
buyer coming back is **not** needed for the order to be paid: a worker job asks G5 for every open
card attempt (§7.4). Opening the card page with `Linking.openURL` needs no new native module; an
in-app browser sheet (`expo-web-browser`) would be nicer but needs a new build, so it is left for
the next native build.

### 5.4 Deadlines and stock

| Clock | Default (setting) | What happens |
|---|---|---|
| Push answer | 3 minutes after SENT | Worker asks G5 when it can (Q-G4); if unpaid, the attempt is EXPIRED; the app offers *Send again* / *Change payment method* |
| Card page | 30 minutes after SENT | Worker asks G5 every 20 s, then marks it EXPIRED |
| Order payment | 30 minutes after placing (P-6) | Worker asks G5 once more, then `fn_cancel_unpaid_order`: CANCELLED (`PAYMENT_TIMEOUT`), stock released, bill CANCELLED |
| Bill on the gateway | the order deadline + 10 minutes | Sent as `requestBillExpiryDate` |

The buyer can also cancel an unpaid order (`POST /orders/:id/cancel`), which releases the stock at
once.

### 5.5 No double charge

- One live attempt per order; a new push only after the last one is answered or 15 s old.
- Before a new push, and before cancelling, the API asks G5 when Q-G4 allows: a bill already paid
  is applied instead of pushed again.
- A second success for the same bill (two different callback references) is recorded as
  **DOUBLE_PAID**, flagged on the order and in the portal, and the seller is told to refund the
  second payment (§10). The order is not paid twice.
- The same callback twice is a no-op (`duplicate`).
- While a payment is HELD the order is not paid again, cancelled, replaced or timed out
  (`PAYMENT_BEING_CHECKED`), and a G5 answer does not settle it: the admin decides.
- An unpaid order is not cancelled by the buyer while a prompt is on the phone.

## 6. States

All moves happen inside database procedures (ADR-003), with the rows locked, and each one appends an
`order_events` row. The app and the API never set a state directly.

### 6.1 Order

```
AWAITING_PAYMENT ──paid──▶ PAID ──seller: ready──▶ READY_FOR_PICKUP ──handover code──▶ DELIVERED
      │                     │                                                         ▲   │
      │                     └──agent collects (or seller marks sent)──▶ SENT ──code───┘   │
      │                     │                                             │               ▼
      ├─timeout/buyer─▶ CANCELLED                                         │          COMPLETED
      │                     └─seller cancels─▶ CANCELLED (refund owed)    │      (buyer confirms,
      │                                                                   │       or 3 days, P-7)
      └─────────────── PROBLEM_RAISED ◀── buyer, from PAID / SENT / READY / DELIVERED
                              │
                              └─admin decides─▶ COMPLETED | REFUNDED
```

| From | To | By | Procedure |
|---|---|---|---|
| — | AWAITING_PAYMENT | Buyer | `fn_place_order` |
| AWAITING_PAYMENT | PAID | System (callback or G5) | `fn_apply_payment_result` |
| AWAITING_PAYMENT | CANCELLED | Buyer, or System at the deadline | `fn_cancel_unpaid_order` |
| PAID | READY_FOR_PICKUP | Seller (pick-up orders) | `fn_seller_mark_ready` |
| PAID | SENT | Agent collects, or seller marks sent when delivering without the app | `fn_delivery_collected` |
| PAID | CANCELLED | Seller, with a reason; the refund is owed (§10) | `fn_seller_cancel_paid_order` |
| SENT, READY_FOR_PICKUP | DELIVERED | Agent or seller with the buyer's handover code | `fn_delivery_handover` |
| DELIVERED | COMPLETED | Buyer (*I received it*), or System 3 days later | `fn_confirm_received`, `fn_auto_complete_orders` |
| PAID, SENT, READY_FOR_PICKUP, DELIVERED | PROBLEM_RAISED | Buyer | `fn_raise_order_problem` |
| PROBLEM_RAISED | COMPLETED, REFUNDED | Admin | `fn_admin_decide_order_problem` |
| CANCELLED (after payment) | REFUNDED | Admin, recording the seller's refund | `fn_admin_record_refund` |

This keeps TRD §19.4's order states (AWAITING_PAYMENT → PAID → SENT | READY_FOR_PICKUP → DELIVERED →
COMPLETED, with CANCELLED, PROBLEM_RAISED, REFUNDED). The finer delivery steps live on the delivery
(§9), not the order.

### 6.2 Bill

`PENDING → ISSUED → PAID`; `PENDING → FAILED` (after the retries run out) `→ ISSUED` (a manual
retry); `ISSUED → CANCELLED` (order cancelled). One per order.

### 6.3 Payment attempt

```
CREATED ──gateway accepted──▶ SENT ──callback success / G5 paid──▶ SUCCEEDED
   │                           │  ──callback failed──────────────▶ FAILED
   └──gateway refused──▶ FAILED│  ──callback not final──▶ PENDING_CONFIRMATION ──▶ SUCCEEDED | FAILED
                               │  ──3 min / 30 min, still unpaid──▶ EXPIRED
                               │  ──a newer attempt started──────▶ SUPERSEDED
                               └──success but amount or merchant wrong──▶ HELD ──admin──▶ SUCCEEDED | FAILED
```

**Late success is never lost.** EXPIRED and SUPERSEDED are not dead ends: a success callback (or a
G5 *paid*) for that bill still settles it, because money really moved. What it does depends on the
order:

| Order is | A success arrives | Result |
|---|---|---|
| AWAITING_PAYMENT | normal | Attempt SUCCEEDED, order PAID |
| CANCELLED by timeout, stock still there | late | Order goes back to PAID (stock taken again), the buyer and seller are told; order event `PAID_LATE` |
| CANCELLED, stock gone | late | Attempt SUCCEEDED, order stays CANCELLED, flagged **REFUND_OWED**; seller and portal told (§10) |
| Already PAID by another attempt | second | Attempt SUCCEEDED, order flagged **DOUBLE_PAID**, refund owed for this attempt |

**HELD.** A success whose amount is not the bill's amount, or whose merchant code is not the
seller's Lipa code, is HELD: the order is not marked paid, the portal shows it, an admin looks at
the gateway's record and decides. The ordering platform credits its own amount and only logs the
difference; Kidili does not (security doc SP-05).

### 6.4 Callback processing — `fn_apply_payment_result`

The API opens and checks the envelope (integration §3.2) and passes the parsed fields to one
procedure, which does in one transaction:

1. Insert into `payment_results` (unique `callback_reference`). A conflict → return `duplicate`.
2. Find the bill by reference (`KDL-…`) or gateway reference; none → row REJECTED, return
   `payment_not_found` (the portal lists these).
3. Lock the bill, its order and the open attempts.
4. Pick the attempt: the SENT or PENDING_CONFIRMATION one, else the newest EXPIRED / SUPERSEDED one,
   else create a `QR` attempt (only if the order is AWAITING_PAYMENT or cancelled by timeout).
5. Check amount and merchant (→ HELD), then apply the outcome (§6.3) and the order change.
6. On PAID: `stock -= q`, `reserved -= q` per line; delete the buyer's cart lines for those
   options; generate the handover code (§9.4); add `order_events`; queue the notifications.
7. Return what happened, for the HTTP answer and the real-time events.

A G5 *paid* answer (card, re-query) goes through the same procedure with source `STATUS_QUERY`
and the attempt it was asked for, with the gateway's `PaymentRefNo` as the reference so a callback
that arrives later for the same payment is a duplicate. (As built, Schema §30: one procedure for
both, `fn_apply_payment_result`; the table is `payment_results`.)

## 7. Real-time tracking

### 7.1 The connection

The app already keeps one Socket.IO connection while in the foreground (`ChatGateway`, path
`/api/v1/socket`, Redis adapter, each socket in `user:<id>`; TRD §19.2). Payment and delivery
events use **the same connection and rooms**. No new gateway, no new client library.

### 7.2 Events (server → app)

| Event | To | Payload | When |
|---|---|---|---|
| `order.updated` | buyer, seller, assigned agent | `{ orderId, number, status, flags, seq, at }` | Every order move; bill ready |
| `payment.updated` | buyer | `{ attemptId, orderId, status, message, seq, at }` | Every attempt move |
| `delivery.updated` | buyer, seller, agent | `{ orderId, status, agentId, seq, at }` (the app fetches the order for the agent's name and photo) | Assigned, collected, on the way, delivered, couldn't deliver |
| `delivery.location` | buyer, seller | `{ orderId, lat, lng, accuracyM, at }` | While ON_THE_WAY, at most every 10 s |
| `agent.invite` | the invited account | `{ sellerId, shopName }` | A seller adds an agent |

Payloads carry ids and states, never the address, phone or items: the app fetches the order when it
needs more. `seq` is the `order_events.id` (a bigserial), increasing per order.

### 7.3 Never missing an event

1. **Source of truth first.** The procedure writes the state and the `order_events` row; the API
   (or worker) publishes **after commit**. A failed publish loses nothing.
2. **Catch-up.** The app remembers the last `seq` per open order. On reconnect, and when a screen
   opens, it calls `GET /orders/:id/events?after=<seq>` and applies what it missed (the ordering
   platform's cursor replay).
3. **Polling fallback.** The pay screen also polls `GET /payments/:attemptId` every 5 s (TRD
   §19.4), so a phone whose socket is down still gets the result.
4. **Pushes** for when the app is in the background: *Payment received*, *Your order is on the way*,
   *Delivered* (§12).
5. **Publishing from the worker.** Timeouts, card polling and auto-complete run in the worker, which
   has no Socket.IO server. It publishes through the same Redis adapter with
   `@socket.io/redis-emitter` (MIT, free, from the Socket.IO project): a new backend dependency,
   no new service. As built, the API publishes the same way, so there is one code path
   (`infrastructure/realtime/order-events.ts`).

### 7.4 Jobs (BullMQ, worker)

| Job | Runs | Does |
|---|---|---|
| `bill.issue` | After placing, then backoff 10 s → 5 min until the deadline | G1 for a PENDING bill |
| `payment.timeout` | At each attempt's `expires_at` | G5 if allowed; else EXPIRED; publish |
| `payment.card-poll` | Every 20 s per open card attempt, up to 30 min | G5; apply a paid answer |
| `order.payment-deadline` | At `payment_due_at` | G5 once more; then cancel and release stock |
| `payments.reconcile` | Hourly | For bills ISSUED in the last 48 h and not PAID, ask G5 (when Q-G4 allows); report the differences in the portal |
| `orders.auto-complete` | Hourly | DELIVERED for 3 days with no problem → COMPLETED (P-7) |
| `delivery.locations-purge` | Daily | Delete location points 7 days after the delivery ended |

**As built (P2.9).** The first four are one task, `payments-sweep`, every 20 seconds: it lists what
is due from the database (`fn_list_payment_work`: BILLS, ATTEMPTS, ORDERS) and acts on it, so
nothing depends on a queued job surviving a restart. A bill's backoff is a Redis key. Push timeouts
therefore land within 20 s of `expires_at`. The sweep also asks
about card attempts superseded or expired in the last hour, and about an order's card page before
cancelling it (2026-12-01). The other three are `payments-reconcile` (:05 every hour,
list RECENT; bills a card page was opened for, the others once `JAMII_STATUS_QUERY_ALL_CHANNELS` is on), `orders-auto-complete` (:20
every hour) and `delivery-locations-purge` (03:45 daily), all East Africa Time
(`workers/payments/payments.worker.ts`). The checkout also asks for the bill at once, so the sweep only
retries.

## 8. Backend structure

### 8.1 Modules

| Module | Holds |
|---|---|
| `modules/cart` | Cart endpoints |
| `modules/orders` | Checkout, orders for buyer and seller, problems, events replay |
| `modules/payments` | Payment endpoints, the callback controller, the `/pay/return` page, the payment service that drives the provider |
| `modules/deliveries` | Agents, assignment, agent actions, locations, handover |
| `infrastructure/payments` | `PaymentProvider` interface, `FakePaymentProvider`, `JamiiGatewayProvider`, `jamii-envelope.ts` (integration §3), `card-token.cache.ts` |
| `workers/payments` | The jobs in §7.4 |
| `modules/admin` | The portal's orders, payments, callbacks, deliveries |

### 8.2 The provider interface

```ts
interface PaymentProvider {
  issueBill(bill: BillRequest): Promise<BillIssued>;                 // G1
  startPush(attempt: PushRequest): Promise<ProviderAccepted>;       // G2 / G3
  startCard(attempt: CardRequest): Promise<{ redirectUrl: string }>; // G4
  queryStatus(gatewayRef: string): Promise<ProviderStatus>;         // G5
  openCallback(body: unknown, headers: Headers, ip: string): CallbackFields; // throws a typed refusal
}
```

Errors are typed: `ProviderRefused` (the gateway said no, with its message) and
`ProviderUnavailable` (no answer, 5xx, not JSON), as `LipaMerchantClient` already separates them.
Every call has a 15 s timeout.

### 8.3 Endpoints (new)

As built (P2). Buyer: `GET /cart`, `PUT` / `DELETE /cart/items/:optionId`, `DELETE /cart?sellerId=`, `POST /checkout`,
`GET /orders?role=buyer`, `GET /orders/:id`, `GET /orders/:id/events?after=`,
`POST /orders/:id/bill/retry`, `GET /payments?role=buyer|seller` (history), `GET /payments/channels`, `POST /orders/:id/payments`,
`GET /payments/:id`, `POST /payments/:id/check`, `POST /orders/:id/cancel`,
`GET /orders/:id/handover-code`, `POST /orders/:id/received`, `POST /orders/:id/problem`,
`GET /orders/:id/location`.

Seller: `GET /orders?role=seller&status=`, `POST /orders/:id/ready`, `POST /orders/:id/assign`
(`{ agentId }` or `{ self: true }`), `POST /orders/:id/mark-sent` (delivering without the app),
`POST /orders/:id/seller-cancel`, `POST /orders/:id/handover/unlock`, `GET` / `POST /me/shop/agents`,
`DELETE /me/shop/agents/:userId`, `GET /orders/:id/location`; at pick-up the seller uses
`POST /deliveries/:orderId/handover`.

Agent: `GET /me/agent-invites`, `POST /me/agent-invites/:sellerId/accept` · `/decline`,
`GET /me/deliveries`, `POST /deliveries/:orderId/collected`, `/start`, `/locations` (a batch),
`/handover` (`{ code }`), `/failed` (`{ reason }`).

Public: `POST /api/v1/payments/callback` (integration §4.6), `GET /api/v1/pay/return`, and with the
fake only, its test page `GET /api/v1/pay/fake/:ref`. None of them is in the app's OpenAPI spec.

Admin (`/api/v1/admin`): `GET /orders?status=&flag=&q=`, `/orders/:id`, `POST /orders/:id/locations`
(audited, only after a problem), `GET /payments?status=HELD|…&flag=DOUBLE_PAID|REFUND_OWED`,
`GET /payment-results?processing=UNMATCHED|…`, `POST /payments/:id/resolve` (`{ succeeded, note }`),
`POST /orders/:id/problem/decide` (`{ refunded, note }`), `POST /orders/:id/refund-recorded`,
`POST /orders/:id/handover/unlock`.

All state-changing endpoints take `Idempotency-Key` where a retry could repeat an effect (checkout,
payments, handover). Every body is in the OpenAPI spec and checked by the e2e conformance tests.

## 9. Delivery tracking

### 9.1 Who delivers (P-3)

- A seller adds an agent by username (`POST /me/shop/agents`); the person gets an `agent.invite`
  and a push, and accepts or declines. An agent can work for several shops; a shop can have up to 20
  agents. A seller can remove an agent; their open deliveries go back to the seller.
- The seller can always deliver themselves (`assign { self: true }`): they are then the agent of
  that delivery and use the same screens.
- A seller who delivers without using the app at all taps **Mark as sent**; there is no live
  location then, and the handover code still closes the order.

### 9.2 Delivery states

```
UNASSIGNED ──seller assigns──▶ ASSIGNED ──agent: "I've collected it"──▶ COLLECTED
                                  │                                        │
                                  └──seller reassigns (before collected)   └──agent: "Start trip"──▶ ON_THE_WAY
                                                                                                   │
                       DELIVERED ◀──handover code (from COLLECTED or ON_THE_WAY)───────────────────┤
                       FAILED    ◀──agent: "Couldn't deliver" + reason ─────────────────────────────┘
                         └──seller: try again (ASSIGNED) or return to shop (order PROBLEM_RAISED for the admin)
```

The order follows: COLLECTED makes it **SENT**, DELIVERED makes it **DELIVERED**. The buyer sees
the delivery's finer steps on the order timeline: *Paid → Agent assigned → Collected → On the way →
Delivered*.

### 9.3 Location

- When the agent taps **Start trip**, the app asks for location permission (foreground only) and,
  while the delivery screen is open, sends its position every 15 s or every 50 m, whichever is
  first, in batches (`POST /deliveries/:orderId/locations`, up to 20 points, each with time and
  accuracy). The screen keeps the phone awake.
- The API accepts points only from the assigned agent, only while ON_THE_WAY, drops points older
  than 2 minutes or less accurate than 200 m, keeps the latest in Redis (`delivery:<orderId>:last`,
  10-minute expiry) and every point in `delivery_locations`, and publishes `delivery.location` to the
  buyer and seller at most every 10 s.
- The buyer's order page shows *On the way — seen 20 s ago, about 1.2 km away* (distance from the
  delivery pin, when the buyer set one) and **Open in maps** (a `geo:` link to the agent's last
  position). With no point for 5 minutes it says *Location not updated since 14:32*.
- Location stops at DELIVERED or FAILED. Points are deleted 7 days after that (§7.4). Nobody else
  ever sees them; the portal sees them only for a problem raised on that order.

This needs **`expo-location`** (free, Expo's own): a native module, so a **new preview build**, not
an EAS Update (tracker P5). Everything else in this design ships over EAS Update.

### 9.4 Handover code (P-4)

- When an order is paid, `fn_apply_payment_result` makes a random 4-digit code and stores only its
  HMAC (keyed with a server secret). The buyer reads it in the app (`GET /orders/:id/handover-code`,
  the plain code kept sealed with `SecretBox` until delivery, then erased).
- The agent (or the seller at pick-up) types it; `fn_delivery_handover` checks it in constant time.
  Five wrong codes lock the handover: the seller and the portal are told, and only the seller can
  unlock it.
- Why: it proves the buyer had the parcel in hand, which matters more now that the seller already
  has the money (D-23).

### 9.5 Later: background location

Tracking with the screen off needs background location permission, a foreground service
notification on Android, and Google Play's background-location declaration. Left out of the first
version; the agent keeps the app open on the way.

### 9.6 Later: a map

An in-app map needs `react-native-maps` (a new build) and a tile source: Google Maps SDK for
Android/iOS (no charge for mobile map loads today, but a Google Cloud project with billing switched
on) or OpenStreetMap tiles (free, with a fair-use policy). Decide when the first version has been
used.

## 10. Problems, cancellations and refunds (D-23)

Kidili does not hold the money, so it cannot pay a buyer back. It **records and follows up**:

| Case | What happens |
|---|---|
| Seller cancels a paid order (out of stock, cannot deliver) | Order CANCELLED with *Refund owed*; the seller is asked to refund the buyer through Lipa; the buyer is told; the portal lists it until an admin records the refund |
| Late or double payment (§6.3) | *Refund owed* on the order, same follow-up |
| Buyer raises a problem | Seller and portal told; admin decides: COMPLETED (no refund) or REFUNDED (after the seller refunds) |
| Seller does not refund | Admin can suspend the shop (BR-SH-03); listed on the portal's dashboard |

If the gateway has a refund call (Q-G8), an admin-triggered refund is a later step.

## 11. Data model (replaces Schema §20's draft rows for cart, orders, payments, payouts, ledger)

New enums: `order_status`, `fulfilment`, `bill_status`, `payment_channel`, `payment_attempt_status`,
`callback_processing`, `delivery_status`, `agent_status`, `order_actor`, `order_flag`
(REFUND_OWED, DOUBLE_PAID, HANDOVER_LOCKED).

| Table | Key columns | Notes |
|---|---|---|
| `cart_items` | `user_id`, `product_option_id`, `quantity` 1–99, `added_price_tzs`, `added_at` | PK (user, option) |
| `orders` | `id` uuid v7, `number` bigint (sequence, shown as #2051), `buyer_id`, `seller_id`, `status`, `fulfilment`, `items_tzs`, `delivery_tzs`, `total_tzs`, `address` jsonb, `phone`, `note`, `flags` order_flag[], `payment_due_at`, `paid_at`, `sent_at`, `ready_at`, `delivered_at`, `completed_at`, `cancelled_at`, `cancel_reason`, `handover_hash`, `handover_sealed`, `handover_tries`, `created_at`, `updated_at` | One per shop checkout |
| `order_items` | `order_id`, `product_id`, `product_option_id`, `name`, `option_label`, `cover_media_id`, `price_tzs`, `quantity` | Frozen at checkout |
| `order_events` | `id` bigserial (the `seq`), `order_id`, `kind` (ORDER, PAYMENT, DELIVERY), `status`, `actor` order_actor, `actor_id`, `note`, `data` jsonb, `at` | Append-only; the timeline and the replay cursor |
| `payment_bills` | `id`, `order_id` unique, `reference` unique (`KDL-2051`), `gateway_ref` unique, `qr_payload`, `amount_tzs`, `merchant_code`, `status`, `tries`, `last_error`, `expires_at`, `issued_at`, `paid_at`, `request_log` jsonb (masked) | One per order |
| `payment_attempts` | `id` uuid v7, `bill_id`, `order_id`, `buyer_id`, `channel`, `msisdn` (push only), `status`, `idempotency_key` unique, `provider_ref`, `callback_reference`, `gateway_message`, `request_log` jsonb (masked), `created_at`, `sent_at`, `expires_at`, `settled_at`, `held_reason` | Written before the gateway is called |
| `payment_results` (built name; designed as `payment_callbacks`) | `id`, `source` (CALLBACK, STATUS_QUERY), `callback_reference` unique, `bill_id`, `attempt_id`, `outcome`, `amount_tzs`, `merchant_code`, `transaction_ref`, `result_code`, `result_message`, `processing`, `reason`, `source_ip`, `payload` jsonb (masked: no phone numbers or names), `received_at` | Every callback, applied or not |
| `shop_agents` | `seller_id`, `user_id`, `status` (INVITED, ACTIVE, DECLINED, REMOVED), `invited_at`, `answered_at` | PK (seller, user) |
| `deliveries` | `order_id` PK, `agent_id`, `status`, `assigned_at`, `collected_at`, `started_at`, `delivered_at`, `failed_at`, `fail_reason` | One per delivery order |
| `delivery_locations` | `id` bigserial, `order_id`, `at`, `lat`, `lng`, `accuracy_m` | Deleted 7 days after the delivery ends |

`payouts` and `ledger_entries` from the §20 draft are **dropped** (D-23). Reconciliation is
`payment_attempts` + `payment_results` against the gateway's statement, by bill reference.

Money is `bigint` whole shillings everywhere (NFR-09). `jamii_app` gets only the procedures, as
for every table since R1 (Schema §6).

New `notification_type` values: ORDER_PAID (seller: *New order*), PAYMENT_RECEIVED (buyer),
ORDER_READY, ORDER_SENT, ORDER_DELIVERED, ORDER_COMPLETED, ORDER_CANCELLED, ORDER_PROBLEM,
REFUND_OWED, AGENT_INVITED, DELIVERY_ASSIGNED.

## 12. Notifications

| To | When | Push text (English; Swahili alongside) |
|---|---|---|
| Seller | Order paid | *New order #2051 — TSh 21,000 paid* |
| Buyer | Payment received | *Payment received for order #2051* |
| Buyer | Payment failed or timed out (only when the app is in the background) | *Your payment didn't go through. Your cart is saved.* |
| Agent | Invited / assigned | *Duka Bora added you as a delivery agent* / *Deliver order #2051* |
| Buyer | Collected / on the way | *Your order is on the way* |
| Buyer, seller | Delivered | *Order #2051 delivered* |
| Seller | Problem raised / refund owed | *A problem was raised on order #2051* |

They go through the existing notifications queue and Activity, like every other push.

## 13. App screens (App Flow §16.8–§16.9 to be rewritten from this)

| Screen | Change |
|---|---|
| Product | **Add to cart** and **Buy now** (adds and opens that shop's checkout) replace *Message the seller* as the main button |
| Cart (new, from the Shops header) | Grouped by shop, steppers, flags, each shop's **Checkout** |
| Checkout (new) | Deliver to / pick up, phone, note, total, **Continue to pay** |
| Pay (new) | First the bill (number, shop, items, delivery, total, pay-by time), *Pay with* (channels from the API) and **Pay TSh …**. Then push: *Check your phone* with the number, amount and a countdown, *Send again*, *Use another number or network*. Card: *Opening the card page…*, then *Confirming your payment*. QR: the code and *Waiting for your payment*. Then *Paid* or *Didn't go through. No money was taken and your cart is saved.* |
| My orders (Profile → Orders) and Order | State, timeline, the shop with Message, the agent (name, photo, Call, Message), *On the way — seen …*, Open in maps, the **handover code**, *I received it*, *Report a problem*, *Cancel* while unpaid |
| My shop → Orders and Order | By state; *Ready for pick-up*, *Assign delivery*, *Mark as sent*, *Cancel order*, *Enter the buyer's code* at pick-up, *Refund owed* notice |
| My shop → Delivery agents | Add by username, the list, remove |
| Deliveries (Profile menu, for agents) | Assigned deliveries; a delivery: address, phone (Call), Open in maps, *I've collected it*, *Start trip*, *Enter the buyer's code*, *Couldn't deliver* |

Every string in English and Swahili, as everywhere else in the app.

**As built (tracker P3, 2026-11-23).** Routes: `/cart`, `/checkout/[sellerId]`, `/order/[id]/pay`,
`/pay/[id]` (the card page's way back), `/order/[id]` (one page for buyer, seller and agent, by the
order's `myRole`), `/orders`, `/shop-orders`, `/shop-agents`, `/deliveries`; App Flow 1.29 §16.8,
§16.9 has what each shows. Choices made while building:

- **Checkout's Idempotency-Key** is kept for a retry of the same order and replaced when anything in
  it changes, since the API refuses a key reused for a different request (`IDEMPOTENCY_KEY_REUSED`).
  Each payment start has its own key.
- **The pay screen shows the bill and waits for Pay** (2026-11-24; at first it started the payment
  chosen at checkout by itself, and the buyer never saw the bill). Checkout only places the order;
  once the bill is ISSUED the screen shows its number, items, delivery, total and pay-by time, then
  *Pay with* starting from the last channel used and the order's phone. `src/orders/pay.ts` keeps
  the attempt on screen; the card page's way back uses it to hand over the attempt. Back from the card page (the app coming to the foreground)
  it calls `POST /payments/:id/check` at once.
- **Live events** (`src/orders/live.ts`) ride the chat's socket (§7.1). The app keeps the last
  `seq` of each order it has read; older events are ignored, and on reconnect each order still on
  screen asks `GET /orders/:id/events?after=`. An attempt shown as settled never goes back to
  waiting because of an event that arrived late. `delivery.location` updates the cached location
  for P5's screen.
- **The QR** is drawn from the bill's payload with `qrcode` 1.5.4 (MIT, pure JavaScript, so EAS
  Update still carries it) on the `react-native-svg` already in the build; dark on white with a
  quiet zone, in both themes.
- **Not in P3:** the delivery pin at checkout and sharing the agent's location (both need
  `expo-location`, P5); a **+** on the Shops cards (a card has no option ids; adding happens on the
  product). *Start trip* moves the delivery to ON_THE_WAY without a location.

## 14. Portal pages

*Shops → Orders* (list by state and flag; an order's page: items, buyer, seller, timeline, bill,
attempts with the masked gateway request and answer, callbacks, delivery and agent, the problem;
actions: decide the problem, record a refund). *Shops → Payments* (attempts; the HELD, DOUBLE_PAID,
REFUND_OWED and unmatched-callback queues; resolve a held one). A dashboard tile for *payments
waiting for review*. Every action audit-logged with new `moderation_action_type` values.

**As built (tracker P4, 2026-11-24).** `/orders`, `/orders/:id`, `/payments` in the portal; App Flow 1.30
§16.11 has what each shows. The *payments waiting for review* count is the held attempts (one page,
"50+" past fifty), with refunds owed and unmatched callbacks beside it; it is read from the existing
list endpoints, so no new API was needed. The masked gateway logs are folded under each bill and
attempt. The location trail is shown only after a confirmation, since every look is audited.
Found while building: the audit log's list (`fn_admin_list_audit`) only names comment, post, user and
report targets, so the money actions (and, since K3–K6b, story, message, room, room post and product
actions) come out without their target; the order page's *Admin history* does show them. Fixing it
is a database change of its own (tracker P4.4).

## 15. Testing

| Level | What |
|---|---|
| Unit | The envelope against PHP-made packets both ways (integration §3.3); callback parsing for both shapes and every outcome word; MSISDN normalising; config refusing a missing secret |
| Database (`*.db-spec.ts`) | Every state move and every refusal; stock reserved, taken and released; idempotent callback; late success after timeout (stock there / gone); double payment; held on amount and merchant; handover tries and lock; locks under two concurrent callbacks |
| e2e | The real adapter against a **gateway stand-in** (decrypts our requests, checks our signature and checksum, answers like the gateway, calls back signed): push success, failure, timeout, duplicate callback, forged callback (bad signature), replayed callback (old timestamp), unknown bill, card with G5; the socket events arrive; the authz sweep covers every new route |
| App | Cart, checkout, pay screen with a fake socket (paid, failed, timed out, reconnect catch-up), agent screens, handover |
| Portal | Orders and payments pages, resolve a held payment |
| UAT with the real gateway | The first real bill, push and callback with a small amount on the owner's phone and a test Lipa merchant; then each channel |

## 16. What changes in the existing documents

The owner confirmed D-23 and P-1…P-7 on 2026-11-20. In the same commit as the first task built from
them:

- **BRS §8.14:** BR-SH-08 (channels: D-24), BR-SH-12 (no payout: D-23), BR-SH-13/14 (refunds
  recorded, not paid by Kidili), new BR-SH-17 delivery agents, BR-SH-18 handover code, BR-SH-19 live
  delivery tracking.
- **TRD §19.4:** rewritten from §5–§8 here; §19.2 gains the payment and delivery events; §5.1 and
  §5.2 the endpoints.
- **Schema §20:** the cart-to-ledger rows replaced by §11 here (and then by a "Changes in version"
  section per migration).
- **App Flow §16.8, §16.9, §16.11:** from §13–§14 here.
- **Release tracker:** C5 and D6 answered by D-24; new rows for the gateway credentials and keys,
  callback reachability, NTP on the hosts, and the card merchant account.

Done 2026-11-20 (tracker P0.5–P0.7): BRS 1.7, TRD 1.24, App Flow 1.28, Schema §20, Release
tracker D6, D7, E12–E14. The database is built (tracker P1): Schema §30.

## 17. Privacy notice and seller rules (wording, tracker P0.6)

**Privacy notice — what the Privacy Policy adds for Shops** (Release tracker E12; Swahili alongside
when the policy is written):

> **When you buy.** Your delivery address, the phone number you give at checkout and your name are
> shared with the shop and with the delivery agent the shop chooses, only for that order. Your
> payment goes through the Jamii billing gateway to the shop's Lipa merchant account; Kidili keeps
> the payment's reference, amount, state and network, never your PIN or card number (the card is
> typed on the gateway's own page).
>
> **When you deliver for a shop.** While a delivery is on the way and the delivery screen is open,
> your phone's location is sent to Kidili and shown to that order's buyer and shop: when you were
> last seen and about how far away. It is not collected at any other time, never shown to anyone
> else, and deleted 7 days after the delivery ends. Kidili staff see it only when a problem is
> raised on that order.
>
> **Your handover code** is shown only to you, and is erased once the order is delivered.

**Seller rules** (Apply to sell; replace rule *paid* and add rule *refund* in the app, tracker P3.8):

| Key | English | Swahili |
|---|---|---|
| `paid` | Buyers pay straight into your Lipa account. Kidili never holds your money and takes no commission for now. | Wanunuzi wanalipa moja kwa moja kwenye akaunti yako ya Lipa. Kidili haishiki pesa zako na haichukui kamisheni kwa sasa. |
| `refund` | If you cancel a paid order, or a buyer paid twice, refund them through Lipa straight away. Kidili records it and can suspend a shop that does not. | Ukisitisha oda iliyolipwa, au mnunuzi amelipa mara mbili, mrudishie pesa kupitia Lipa mara moja. Kidili inarekodi na inaweza kusimamisha duka lisilofanya hivyo. |
| `send` (unchanged meaning) | Send a paid order, or have it ready for pick-up, without delay. | Tuma oda iliyolipwa, au iandae ichukuliwe, bila kuchelewa. |

The Swahili wording is a draft for the owner's Swahili review (Release tracker E8).

**The same, in Swahili** (draft for the owner's Swahili review, E8):

> **Unaponunua.** Anwani ya kuletewa, namba ya simu unayotoa unapolipia na jina lako vinatumwa kwa
> duka na kwa msafirishaji ambaye duka linamchagua, kwa oda hiyo tu. Malipo yako yanapita kwenye mfumo
> wa malipo wa Jamii hadi akaunti ya Lipa ya duka; Kidili inahifadhi kumbukumbu ya malipo, kiasi,
> hali yake na mtandao, kamwe si PIN yako wala namba ya kadi yako (kadi inaandikwa kwenye ukurasa wa
> mfumo wa malipo wenyewe).
>
> **Unaposafirisha oda za duka.** Oda ikiwa njiani na skrini ya usafirishaji ikiwa wazi, mahali simu
> yako ilipo panatumwa kwa Kidili na kuonyeshwa kwa mnunuzi wa oda hiyo na kwa duka: ulionekana lini
> mara ya mwisho na uko umbali gani takriban. Hapakusanywi wakati mwingine wowote, hapaonyeshwi kwa mtu
> mwingine, na hufutwa siku 7 baada ya usafirishaji kumalizika. Wafanyakazi wa Kidili hupaona tu
> tatizo linapoibuliwa kuhusu oda hiyo.
>
> **Namba yako ya makabidhiano** inaonyeshwa kwako tu, na hufutwa oda ikishafikishwa.

**Approved by the owner, 2026-12-02** (*proceed*): the notice and the seller rules as above. Where
they are used:

| Where | What | State |
|---|---|---|
| Checkout, under the total | `checkout.sharedDelivery` / `checkout.sharedPickup`: *Your name, phone number and address go to the shop and its delivery agent, only for this order.* (pick-up: the shop only) | In the app, 2026-12-02 |
| Apply to sell, the rules | `sellers.rules.paid`, `sellers.rules.refund`, `sellers.rules.send` | In the app since P3.8 |
| A seller cancelling a paid order | `orders.sellerCancelBody`: *you must refund them through Lipa* | In the app since P3 |
| Agent's delivery screen | The location sentence, when live location is built | With P5.1 |
| The Privacy Policy | The three paragraphs above | Waits for the policy page itself (Release tracker E12) |
