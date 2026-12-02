# Kidili — Payment review

**Date:** 2026-12-01 · **Scope:** Shops payments end to end: the app's checkout and pay screens, the
API, the worker, the procedures, the gateway adapter, the UAT deployment · **Asked by:** the owner,
after ordering on UAT with Mixx by Yas and getting no prompt on the phone

**Reads with:** [10 Integration](10-payment-integration.md) · [11 Design](11-payment-design.md) ·
[12 Security](12-payment-security.md) · [Tracker](backlog/k6-payments-delivery.md) P7

This is a code-and-config review by the engineer. The real gateway had not been called when it was
written; since 2026-12-02 it has been asked read-only questions (§4.2).

## 1. Why no prompt came

UAT ran `PAYMENTS_PROVIDER=fake` until 2026-12-02. The fake never contacts a network: it waits 3 seconds and reports
*paid*. No choice of network or number can produce a prompt. The app said *Check your phone* anyway, so
the test looked like a fault.

The real adapter is written and tested against a gateway stand-in, but could not have been switched on:

| # | Blocker | Now |
|---|---|---|
| B1 | Kidili has no gateway credentials of its own (tracker P0.2, P0.3) | The ordering platform's for now (D-25); §4.2 |
| B2 | The UAT compose file passed none of the `JAMII_*` / `CARD_*` settings, and mounted no keys | Fixed |
| B3 | No base URL was set | Fixed: production's are the defaults, `http://10.26.203.99:8444` and `https://selfcare.kimtandao.co.tz` (owner, 2026-12-01; the bill and push address is the ordering platform's release 1.13.1) |
| B4 | Not known whether the gateway can reach Kidili's callback URL, or from which address (Q-G1) | **Open.** From the internet the UAT callback route answers (401 to an unsigned body, as it should) |

## 2. Faults found and fixed

The fake hides all of these: it never times out, never half-answers and settles in 3 seconds.

| # | Severity | Fault | What could happen | Fix |
|---|---|---|---|---|
| F1 | High | A push the gateway did not answer in 15 s, or answered with a 5xx, was marked *failed* | The prompt may be on the phone. The app said *no money was taken* and offered another: **two charges** | Treated as sent and waited for; the callback settles it. Only a connection that was never made is a failure |
| F2 | High | Card has no callback and the worker only asked about *open* card attempts | Buyer opens the card page, changes to Mixx, goes back to the browser and pays by card: **money taken, never recorded, order cancelled** | Superseded and expired card attempts are asked about for an hour, and an order with one is asked about before it is cancelled and hourly for 48 h |
| F3 | High | A payment HELD for an admin (wrong amount or merchant) did not stop anything | Money had moved, yet the buyer could pay **again**, and the 30-minute deadline **cancelled the order** under the admin | Paying, cancelling, replacing and timing out refuse (`PAYMENT_BEING_CHECKED`) until the admin decides |
| F4 | High | A status answer (G5) *paid* would settle an order with a HELD payment | The same wrong payment passes, going round the amount check (SP-05) | G5 never settles such an order |
| F5 | High | One circuit breaker for both gateway hosts | The card host down (it is asked every 20 s) **stopped every mobile-money payment** | One breaker per host |
| F6 | High | The callback route allowed 60 a minute per address, and all callbacks come from the gateway's address | Over 60 payments a minute are refused with 429: **paid orders nobody hears of** | 1,200 a minute |
| F7 | Medium | The buyer could cancel while the prompt was on the phone | Cancels, then approves: money for a cancelled order | Refused (`PAYMENT_IN_PROGRESS`) while the prompt lives |
| F8 | Medium | The pay screen kept the payment only in memory | App closed during the prompt: reopened, it showed the bill and **Pay** as if nothing was sent | It resumes the waiting (or held) payment |
| F9 | Medium | After a timeout the app said *No money was taken*, and push had no way to ask | Untrue: the network may still confirm | New words, and *I've paid: check now* on push and after a timeout |
| F10 | Medium | An API restart between writing an attempt and recording the answer left it *starting* for ever | A pay screen that never ends | The worker expires it after 2 minutes |
| F11 | Medium | No payment list or history for the buyer or the seller | What the owner reported | §3 |
| F13 | High | The callback parser ignored `result_status`, `boq_ref_no`, `salesRefNo`, `result_desc`, which the ordering platform accepts | A flat `result_status: FAILED` with `result_code: 0` would read as **paid**; one naming only `boq_ref_no` would be refused | Read, with tests |
| F14 | Medium | `requestChannelID` was sent as text; the ordering platform sends a number, and this gateway refuses unexpected bodies | Every bill could be refused | Sent as a number |
| F15 | Medium | Status queries used only the card host, so they needed card credentials | Push could not be asked about at all | `/bills/status` on the bill gateway (G7), the card host as fallback |
| F16 | High | G7 read PascalCase (`IsPaid`, as the ordering platform's unreleased code); production answers camelCase (`isPaid`, `paymentRefNo`), found 2026-12-02 | Every status check refused: a paid push whose callback was lost would be cancelled | Both read, with production's answer as a test |
| F12 | Low | Test mode said *Check your phone* | What misled the owner | The bill and the waiting screen say nothing is sent to any phone |

## 3. What was added

- **Payments** (☰ menu): every payment with All / Paid / Waiting / Not paid; a row opens the method,
  number, order, bill number, receipt and times, and **Pay this order** when it is still unpaid. An
  order's page has *Payments for this order*.
- **Payments received** (My shop): what buyers paid, who, for which order, with the receipt. The
  buyer's number is not shown to the seller.
- `GET /payments?role=buyer|seller&status=&orderId=`. Both lists update live.
- The portal already had Shops → Payments (held, paid twice, refund owed, unmatched, all).

The callback-to-WebSocket path was already right. It is now proved through the real adapter: a Mixx by
Yas push (`psp: Tigo`), the encrypted and signed callback, and `payment.updated` and `order.updated`
arriving on the buyer's and the seller's sockets (`test/payments-gateway.e2e-spec.ts`).

## 4. To get real prompts

1. **Gateway team, for Kidili:** client id, secret (≥ 32 characters), key id, channel id, external
   system code, requested-by code, the gateway's public key; callback client id and secret; for card and
   status queries, a merchant code and API key.
2. **Us:** make the callback key pair (`npm run payments:callback-key -- <dir> <kid>`), give the gateway
   team the **public** key and key id, put the private key and their public key in
   `/home/jamii-air/secrets` (uid 1000, mode 0400).
3. **Both:** the callback URL the gateway can reach, and the address it calls from
   (`JAMII_CALLBACK_ALLOWED_IPS`).
4. Put the values in the host `.env`, `PAYMENTS_PROVIDER=jamii`, recreate `api` and `worker`. The API
   refuses to start and names anything missing or wrong.
5. One TSh 1,000 order to a real Lipa merchant, then each network (security doc §6.1).

**It is real money from then on**: UAT would use the production gateway, and buyers' payments go to
the sellers' Lipa accounts. Do it with sellers whose Lipa code is real, and cancel the unpaid fake
orders first: their bills do not exist on the real gateway.

### 4.1 What the ordering project has (checked 2026-12-01, values not read out)

| Need | There | For Kidili |
|---|---|---|
| Client id, secret, key id | `.env.production`, `.env.uat` (different in each) | The **ordering platform's** identity. Kidili's own is still needed (P0.2) |
| Gateway public key | `keys/gateway_public_key.pem` (production) | Public: can be used as it is |
| Callback client id, secret, key id, private key | One set, the same in UAT and production | Not to be shared: whoever holds the secret can forge paid callbacks to the ordering platform |
| Card merchant code and API key | One set, the same in UAT and production, commented as shared by all merchants | Ask whether Kidili may use it (Q-G6) |
| Channel id, external system code, requested-by code, FSP code | Defaults in `install.sh` | Ask for Kidili's own: they say whose bill it is |
| Production bill and push address | `install.sh` 355–360, release 1.13.1: `http://10.26.203.99:8444/` (before it `10.0.3.13:8444`, which was wrong) | Already Kidili's default. The UAT host reached it on 2026-11-18 for the Lipa sign-in |
| Production card address | `install.sh` 336: `https://selfcare.kimtandao.co.tz/`, the same in UAT | Already Kidili's default |
| Callback address | UAT: `http://10.0.3.3:9099/…`, because the **UAT** gateway (`10.0.3.60`) cannot reach the public address. Production: `install.sh` 411–415 uses the public `https://jamiierpapi.kimtandao.co.tz/…`; its DEPLOY.md and `docker-compose.prod.yml` still speak of port 9099 on the internal network | With the **production** gateway try Kidili's public address, `http://41.59.227.223:4011/api/v1/payments/callback`; with the UAT gateway `http://10.0.3.3:4011/…`. Neither is proved (Q-G1) |
| Credentials | `install.sh` 257–263: *not in this script*; from `.env.production` beside it | As the rows above |
| The gateway's source address | Not set there (any address is accepted) | Still to ask |
| UAT gateway | `http://10.0.3.60:3000` | A place to try without real money, if the gateway team gives Kidili UAT credentials |

### 4.2 The ordering platform's credentials, for now (D-25)

The owner, 2026-12-02: use the ordering platform's production credentials, *it is the same for now*. The
values needed (bill, callback and card; nothing else) are copied to a folder outside git that only the
owner's account can read. On UAT, which runs `jamii`, since 2026-12-02 (`deploy/uat/README.md`).

| Checked 2026-12-02, read only | Result |
|---|---|
| Kidili's config loads them (`loadConfig`, provider `jamii`, card on) | Yes |
| The callback private key and the gateway public key are usable and are different pairs | Yes |
| G7 `/bills/status` for a bill that does not exist | *Missing required fields: kid, payload* to plain JSON, then *Bill not found* to the sealed request: the gateway read our packet, and G7 exists in production |
| Card token (G4) | Issued |
| G5 for a bill that does not exist | Refused (*error has occurred*): expected to be so, not proof |

What sharing means: the callback URL goes with each bill and push, so results come to Kidili; whoever
has the callback secret can forge paid callbacks to **both** systems; a rotation must be done in both;
bills appear under the ordering platform's system code. Not proved until the first real payment: that a
bill and push are accepted, that the callback reaches Kidili and from which address
(`JAMII_CALLBACK_ALLOWED_IPS` starts as the gateway's own; a refused callback logs its address), and that
the gateway encrypts callbacks with the key we copied.

## 5. Still open

| # | What | Why it matters |
|---|---|---|
| O1 | **Answered 2026-12-02:** G7 answers for push in production and found the payment whose callback was refused; `JAMII_STATUS_QUERY_ALL_CHANNELS=true` on UAT. Still to see: whether `paymentRefNo` equals a callback's own reference (one payment shown as two if not) | Watch the first payment that has both |
| O2 | Does the gateway retry callbacks (Q-G5)? | With O1 unanswered it is the only safety net |
| O3 | Plain HTTP to the gateway (Q-G10) | Bodies are encrypted and signed, but not the headers; production gate |
| O4 | No refund call (Q-G8) | Refunds stay the seller's to make; the portal records them |
| O5 | One day reconciled with the gateway's statement (P6.5) | Production gate |
| O6 | The API e2e run ends with *Connection is closed* (exit code 1, every test passing) | Not from this change: the same on the commit before it (`openapi.e2e-spec.ts`). Worth fixing: it can turn CI red |

## 6. The first real payments (2026-12-02)

| Time (UTC) | What | Result |
|---|---|---|
| 07:34 | #1005, Mixx, twice | G1 *Bill created*. G3 HTTP 400 *timeout of 5000ms exceeded*, the gateway's own limit to Tigo; no prompt; failed, as the ordering platform also treats it. Order cancelled by the owner |
| 07:36 | #1006 (TSh 150), Mixx | G3 *received and is being processed*; the prompt came and was approved |
| 07:37 | The callback | From `41.59.225.34`, refused: only `10.26.203.99` was allowed. The gateway did not send it again (`isPaymentNoficationSent: false`) |
| 07:40 | One more Mixx push | *timeout of 5000ms exceeded* again |
| 07:43 | G7 by hand | Paid: TSh 150, Tigo, receipt `AZM…`, our Lipa code. The order's deadline moved an hour by hand so it could not be cancelled |
| 07:47 | `41.59.225.34` allowed; G7 fix (F16) and `JAMII_STATUS_QUERY_ALL_CHANNELS=true` deployed | — |
| 08:05 | The hourly check | #1006 **paid** from G7 (`STATUS_QUERY`, applied) |

Learned: the gateway calls back from `41.59.225.34` (public), so the public callback URL works; the
gateway does not retry a refused callback; G7 answers for push in production (O1). Mixx timed out at the
gateway two times in three; only the gateway team can change that. Payment settings in the portal
followed (Schema §33).
