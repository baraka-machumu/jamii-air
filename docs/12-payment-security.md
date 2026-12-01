# Kidili — Payment, cart and delivery security

| | |
|---|---|
| **Version** | 1.1 (2026-11-23: the API built (tracker P2); SP-01 the fake's test path as built; §6.1 two checks done) · 1.0 (2026-11-20: first version, written before any code; nothing built yet) |
| **Scope** | The cart, checkout, payments through the Jamii billing gateway (push, card, QR), the payment callback, real-time payment and delivery events, delivery agents and their location |
| **Against** | OWASP API Security Top 10 (2023), TRD §11 (SE-01…11), Schema §9 (SR-01…07), the [security review](09-security-review.md) |
| **Reads with** | [10 Payment gateway integration](10-payment-integration.md) · [11 Payment, cart and delivery design](11-payment-design.md) · [Tracker](backlog/k6-payments-delivery.md) |

This is the security design for the payment work: what must be protected, from what, and the
controls (SP-01…) every task in the tracker is checked against. Section 4 records weaknesses found
in the ordering platform's integration, so Kidili does not copy them. A review of the built code,
like doc 09, comes at the end of the work (tracker P6.4).

---

## 1. What is protected

| Asset | Why it matters |
|---|---|
| The **order paid** state | It tells the seller to hand over goods. A forged *paid* is theft from the seller |
| The gateway credentials: client secret, callback secret, card API key, Kidili's callback **private key** | With them anyone can sign requests as Kidili or forge callbacks |
| Buyers' phone numbers, addresses, names | Personal data (NFR-11); a phone number also receives PIN prompts |
| Agents' live location | Shows where a person is, in real time |
| The handover code | Proves the buyer received the parcel |
| The seller's Lipa code | Where the money goes; changing it redirects payments |
| Card data | **Never** reaches Kidili (hosted page); must stay that way |

## 2. Threats

| # | Threat | Where | Control |
|---|---|---|---|
| T-01 | A forged callback marks an unpaid order paid | `POST /payments/callback` | SP-01, SP-02, SP-03, SP-05 |
| T-02 | A real callback is sent again to pay a second order or replay later | Callback | SP-02, SP-04 |
| T-03 | A real callback for a small amount pays a large order | Callback | SP-05 |
| T-04 | A payment for another merchant's bill is applied to a Kidili order | Callback | SP-05 |
| T-05 | Two callbacks (or a callback and a G5 answer) race and the order is paid twice or stock goes wrong | Callback, jobs | SP-04, SP-06 |
| T-06 | Someone floods a stranger's phone with PIN prompts | `POST /orders/:id/payments` | SP-07 |
| T-07 | A buyer reads or acts on another buyer's order, an agent on another shop's delivery (BOLA) | Orders, deliveries | SP-08 |
| T-08 | The price is changed by the app at checkout | `POST /checkout` | SP-06 |
| T-09 | Credentials or keys leak through git, the image, logs, or the portal | Config, logs | SP-09, SP-10, SP-11 |
| T-10 | Requests to the gateway are read or changed on the network | Kidili ↔ gateway | SP-12 |
| T-11 | A drifted clock makes the gateway refuse Kidili, or Kidili accept stale callbacks | Hosts | SP-13 |
| T-12 | Someone subscribes to another user's payment or location events | Socket.IO | SP-14 |
| T-13 | An agent's location is kept or shown longer or wider than needed | Deliveries | SP-15 |
| T-14 | The handover code is guessed | Handover | SP-16 |
| T-15 | The card return page or deep link is used to fake *paid* | `/pay/return`, `jamiiair://pay/…` | SP-17 |
| T-16 | A seller changes their Lipa code to someone else's, or the code is wrong | Sellers | SP-18 |
| T-17 | An admin resolves a held payment or records a refund without a trace | Portal | SP-19 |
| T-18 | The gateway is down or slow and requests pile up | API, worker | SP-20 |

## 3. Controls

Each control is a requirement on the code. The tracker task that builds it names the control; the
review at the end checks it.

**SP-01 — The callback signature is always checked.** The callback is encrypted to Kidili's
callback public key, which is not secret, so decrypting it proves nothing about who sent it
(integration §3.2). Only the `signature` header, an HMAC with the callback secret, does. It is
checked on every callback, in constant time, after decryption, with `client_id` and `timestamp`
from the decrypted body. There is **no setting to switch it off**; the `fake` provider has its own
test-only path that the API refuses to load when `NODE_ENV=production`. As built: `PAYMENTS_PROVIDER=fake` is refused in production (the default there is `off`), and the fake's plain callback body is accepted only from the machine itself. A missing or wrong
signature → 401, logged with the source address and a short fingerprint of the configured secret
(never the secret), as the ordering platform does.

**SP-02 — Every callback is fresh.** `timestamp` is required. Outside ±300 s of the host's UTC
clock → 409 `replay_detected`. The checksum, when present, must match.

**SP-03 — Callbacks come only from the gateway.** `JAMII_CALLBACK_ALLOWED_IPS` is required when
the provider is `jamii`; the API refuses to start without it. The same list is applied at nginx in
production. The source address is the socket address, or `X-Forwarded-For` only from the trusted
proxy (SE-11). The callback route has its own limit (60 per minute per address) and is excluded
from the per-user limit (TRD §19.4).

**SP-04 — A callback applies once.** `payment_results.callback_reference` is unique; the insert
comes first inside the transaction, so two copies racing end with one applied and one `duplicate`.
A G5 *paid* answer uses the gateway's `PaymentRefNo` as its reference, so a callback for the same
payment that arrives later is a duplicate too.

**SP-05 — Kidili's own figures decide.** A success is applied only when the callback's amount
equals the bill's `amount_tzs` and its merchant code equals the seller's Lipa code (when the
callback carries them). Otherwise the attempt is **HELD** and the order is not paid; an admin
decides after checking the gateway's record. The bill reference must be one Kidili issued
(`KDL-…` or a stored gateway reference). A callback with no live attempt creates a `QR` attempt only
while the order is unpaid or cancelled by timeout.

**SP-06 — Money and state live in the database.** Prices, the delivery fee and totals are read from
the database inside `fn_place_order`; the app sends only ids and quantities. Every state change is
a procedure that locks the rows it changes (`FOR UPDATE`, always in the same order: bill → order →
attempts → options) and appends an event (ADR-003). Amounts are `bigint` shillings. Attempts are
written before the gateway is called, with a unique idempotency key.

**SP-07 — Push prompts cannot be used to harass.** Per order: one live attempt, at most 5 pushes.
Per phone number: at most 10 pushes an hour across Kidili. Per buyer: at most 20 payment starts an
hour. A push goes only to a number the buyer typed for their own order. Counters in Redis; a refusal
is 429 `TOO_MANY_PAYMENT_REQUESTS`.

**SP-08 — Each person sees only their part.** Every order, payment and delivery route checks the
caller in the procedure (as every Kidili procedure takes the viewer): the buyer their own orders;
the seller their shop's orders; an agent only deliveries assigned to them, and only while assigned;
a blocked pair cannot place orders with each other. Not found and not yours look the same (404). The
e2e authz sweep (`authz.e2e-spec.ts`) covers every new route for anonymous, another user and a
suspended account. The agent sees the buyer's address and phone only from assignment until the
delivery ends.

**SP-09 — Secrets are files, not code.** Keys and secrets live in files mounted into the containers
(`/run/secrets/…`, mode 0400, owned by the API user) or in the host `.env`, never in git, the image
or the build context (`.dockerignore`). The API checks at start that each is present and long enough
(client secret ≥ 32 characters, RSA key ≥ 2048 bits) and refuses to start otherwise. The card token
is kept only in Redis, one for Kidili, expiring a minute before the gateway's 10 minutes.

**SP-10 — Keys can be replaced.** Each key has a `kid`. To rotate the callback key: make a new
pair, give the gateway the new public key with a new `kid`, keep both private keys loaded and pick by
the packet's `kid` until the gateway has switched, then remove the old one. Secrets rotate the same
way with the gateway team. The runbook is in the deploy README (tracker P6.3).

**SP-11 — Logs and the portal never hold secrets or full personal data.** Not logged anywhere: the
client and callback secrets, the API key, the card token, the envelope's `key` and `hmac`, a
decrypted callback in full, the handover code. Phone numbers appear as the last three digits in
logs and in full only on the order page of someone allowed to see it. The masked request and the
gateway's answer kept on the attempt (`request_log`) and the callback's `payload` have phone numbers
and names removed before they are stored.

**SP-12 — Transport.** Kidili → card host: HTTPS with certificate checks (the default). Kidili →
bill gateway: the gateway is HTTP on a private address (`10.26.203.99:8444`). The body is encrypted
and the request signed, so it cannot be read or changed unnoticed, but the headers travel in clear.
Accepted for UAT on the private network (§5, AR-1); HTTPS is asked of the gateway team (Q-G10) and
is a production gate. The callback reaches Kidili over HTTPS in production (nginx); on UAT it comes
to the API's port directly (the same as the app does today).

**SP-13 — Clocks.** UAT and production hosts run chrony against a reachable NTP source; the deploy
check fails when the offset is over 2 seconds. Kidili's timestamps are UTC Unix seconds.

**SP-14 — Real-time events go only to the right people.** Events are emitted only to `user:<id>`
rooms (a socket joins only its own, after the token check, TRD §19.2); there are no per-order rooms
a client can ask to join. The payload carries ids and states, not addresses, phones or items.
Location events go only to the order's buyer and seller.

**SP-15 — Location is collected narrowly.** Only from the assigned agent, only between *Start trip*
and the end of the delivery, only while the delivery screen is open (foreground, P-5). Shown only to
that order's buyer and seller. Points deleted 7 days after the delivery ends; the latest point in
Redis expires after 10 minutes. The agent sees *Sharing your location with the buyer* while it is on
and can stop it. The privacy notice gains a paragraph about it (tracker P0.6).

**SP-16 — The handover code resists guessing.** 4 random digits from a secure random source; only
an HMAC with a server key is used for checking, compared in constant time; the readable copy is
sealed (`SecretBox`) and erased at delivery. Five wrong tries lock it (the seller unlocks). Only the
assigned agent (or the seller at pick-up) can try, and only once the parcel is collected.

**SP-17 — Coming back from the card page proves nothing.** `/pay/return` and the
`jamiiair://pay/<id>` link only make the app ask the API; the API asks the gateway (G5). No state
changes because a page was opened. The return page has no data in it, sends `Referrer-Policy:
no-referrer`, and does not echo its query string into the page.

**SP-18 — The seller's Lipa code is trusted only from Lipa.** It is set at approval from the Lipa
sign-in (K6a.2) and not editable in the app. Changing it needs a new Lipa sign-in by the seller.
`fn_place_order` copies it onto the bill, so later changes do not affect bills already issued.

**SP-19 — Money actions in the portal are audited.** Resolving a held payment, recording a refund,
deciding a problem, unlocking a handover: each needs a note, writes `moderation_actions` with the
admin, and shows on the order's timeline. Viewing an order's location trail (only for a problem) is
audit-logged like viewing a seller's ID photo.

**SP-20 — The gateway being slow does not take Kidili down.** Every call has a 15 s timeout; bill,
timeout and polling work runs in the worker with backoff; a circuit breaker stops new pushes for a
minute after 5 failures in a row and the app says *Payments are busy, try again shortly*. The
callback endpoint answers quickly: it does no outbound call.

## 4. Weaknesses found in the ordering platform's integration

The ordering platform (`ordering` repo, release 1.13.5) is the working reference for the wire
format. Reading it for this design found the points below. They are noted so Kidili does not copy
them; they may be worth passing to the ordering team. None was tested against their servers.

| # | What the ordering code does | Risk | Kidili |
|---|---|---|---|
| OR-01 | `PAYMENT_CALLBACK_VERIFY_SIGNATURE`, `…_VERIFY_CHECKSUM` and `…_REPLAY_WINDOW=0` switch the checks off | With the signature off, anyone with the (public) callback key can forge a valid callback | SP-01, SP-02: no switches |
| OR-02 | The replay check is skipped when the callback has no `timestamp`; the checksum when it has none | A forged or replayed callback simply leaves them out | SP-02: timestamp required |
| OR-03 | `PAYMENT_CALLBACK_ALLOWED_IPS` empty means any address | No network barrier | SP-03: required |
| OR-04 | On an amount mismatch it logs a warning and credits the **recorded** amount; the merchant code is not compared | An underpayment settles the order in full; a payment to another merchant can settle an order | SP-05: HELD |
| OR-05 | A callback that matches an order with no payment creates one for the order's balance | With OR-01, a forged callback creates and completes a payment | SP-05: only while unpaid, amount must match |
| OR-06 | Logs the full decrypted callback (`callback-decrypted-payload-real-data`) and the raw request | Personal and payment data in log files | SP-11 |
| OR-07 | Stores the card gateway's bearer token per customer in a database table | A shared credential copied into many rows | SP-09: one token in Redis |
| OR-08 | A push resend sets `payment_state` back to `bill_sent` directly, outside the state machine | A payment waiting for its callback can be moved backwards | Design §6.3: a new attempt each time |
| OR-09 | A bill is "submitted" on any HTTP 2xx, without reading `Status` / `Error` | A refused bill looks ready | Integration §4.1: checks both |
| OR-10 | Payments get `paid_at = now()` when created, before anything is paid | Reports show unpaid payments as paid at that time | `settled_at` set only on success |
| OR-11 | The gateway and the Lipa login are called over HTTP | Headers and the signature travel in clear on the network | SP-12, AR-1 |

Kidili's own K6a.2 Lipa merchant login calls the same HTTP host, so the seller's Lipa passphrase
crosses the private network unencrypted today. That belongs with AR-1 and is fixed by the same
HTTPS request (Q-G10).

## 5. Accepted risks (with the trigger to revisit)

| # | Risk | Why accepted | Revisit when |
|---|---|---|---|
| AR-1 | The bill gateway (and the Lipa login) over HTTP on the private network | The body is encrypted and signed; only Lipa's network sees it; the gateway has no HTTPS today | Before production (gate) |
| AR-2 | The buyer has no money-back from Kidili if a seller does not deliver (D-23) | The owner's decision; sellers are Lipa-checked and admin-approved; handover code; suspension | Problem rate above 2 % of orders, or the gateway offers holding or refunds |
| AR-3 | Agent tracking stops when the agent's screen is off (P-5) | Background location adds a permission, a Play Store declaration and battery cost | Buyers complain about stale positions |
| AR-4 | The card token is one shared credential for all buyers | That is the gateway's design | The gateway offers per-transaction keys |

## 6. Checklists

### 6.1 Before the real gateway is used on UAT

- [x] Credentials and keys in place. UAT: the ordering platform's, accepted by the owner (D-25, 2026-12-02; the risk is in 13 §4.2). **Before production: Kidili's own**, none of the ordering platform's
- [ ] Our callback public key given to the gateway team with its `kid`; the private key only on the host, 0400
- [x] Envelope tests pass against PHP-made packets both ways (2026-11-23, tracker P2.1)
- [x] The gateway stand-in e2e suite passes, including forged, replayed, duplicate and mismatched callbacks (2026-11-23, `payments-gateway.e2e-spec.ts`)
- [ ] `JAMII_CALLBACK_ALLOWED_IPS` set; a callback from another address is refused (tested: the refusal is in `jamii-gateway.provider.spec.ts`; the setting waits for the gateway's addresses)
- [ ] chrony running on the UAT host; offset under 2 s
- [ ] Logs checked after a test payment: no secret, token, full phone number or decrypted callback
- [ ] A small real payment on the owner's phone settles; a declined prompt fails cleanly; a second push after success is refused

### 6.2 Before production (in addition)

- [ ] The gateway over HTTPS (AR-1), or the owner accepts the risk in writing
- [ ] nginx: the callback path allowlisted to the gateway's addresses; TLS on the API host
- [ ] The key rotation runbook tried once on UAT
- [ ] The privacy notice covers delivery location and phone sharing with agents
- [ ] The security review of the built code done and recorded (like doc 09)
- [ ] Reconciliation run against a gateway statement for a full day of UAT payments with no unexplained difference

## 7. If something goes wrong

| Event | First steps |
|---|---|
| A secret or private key may have leaked | Switch `PAYMENTS_PROVIDER` to `fake` (stops new payments); ask the gateway team to revoke and issue new credentials; rotate (SP-10); review `payment_callbacks` since the suspected time for anything not matching the gateway's statement |
| Callbacks with bad signatures appear | They are refused (SP-01); check the source addresses in the log; if they come from the gateway, the secret is out of step — confirm with the gateway team |
| The gateway is down | Circuit breaker (SP-20); the app says so; unpaid orders time out and release stock; reconciliation catches late payments when it is back |
| A payment shows HELD | An admin compares with the gateway's record and resolves it in the portal (SP-19) |
