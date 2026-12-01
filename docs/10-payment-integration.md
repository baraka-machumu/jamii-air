# Kidili — Payment gateway integration

| | |
|---|---|
| **Version** | 1.3 (2026-12-01: §6 the base URLs default to production's; card needs the merchant code and key only; an unanswered push is waited for; see 13 Payment review) · 1.2 (2026-11-24: §11 the fake gives its test outcomes only to the test numbers …0000–…0003) · 1.1 (2026-11-23: built in the API against the fake provider and a gateway stand-in, tracker P2; §6 settings as built; §11) · 1.0 (2026-11-20: first version, from a study of the Jamii ordering platform's working integration; nothing built yet) |
| **Status** | Built in the API (tracker P2), tested against the ordering platform's PHP and a gateway stand-in. Read-only calls to the production gateway work (2026-12-02, 13 §4.2); no bill or push has been sent. Credentials: the ordering platform's for now (D-25). |
| **Reads with** | [11 Payment, cart and delivery design](11-payment-design.md) · [12 Payment security](12-payment-security.md) · [Tracker K6 payments and delivery](backlog/k6-payments-delivery.md) |
| **Source studied** | The Jamii ordering platform (`My-Tasks/projects/ordering`, release 1.13.5): `backend/app/Services/BillPaymentClient/*`, `Services/Payments/*`, `Services/Billing/OrderBillSubmitter.php`, `PaymentCallbackController`, `DataTransferObjects/CallbackData.php`, `config/services.php`, `backend/docs/PAYMENT_CALLBACK.md`, and the *Jamii Wezesha Integration API Guide v1.0* |

This document says what the Jamii billing gateway expects on the wire, as the ordering platform
uses it in production today, and how Kidili will call it. It is the contract the Kidili adapter
(`JamiiGatewayProvider`, design §8) is built and tested against. Where the ordering code is the
only evidence and the gateway team has not confirmed something, it is marked **To confirm** and
listed in §10.

---

## 1. What Kidili takes from the owner's decision

The owner, 2026-11-20: buyers pay **straight into the seller's merchant account**, by **push
payment** (a PIN prompt on the buyer's phone) or by **Visa / Mastercard** card checkout, through the
same gateway the ordering platform uses. This answers D-21 (which provider) and changes D-20 (who
pays the seller): see design §2.

What this means for the integration:

| Point | Effect |
|---|---|
| The money goes to the seller's Lipa account | Every bill carries the seller's **Lipa code** (`sellers.lipa_code`, kept since K6a.2) as `merchantCode`, and every Jamii Wallet / T-Pesa push carries it as `utility_code` and `beneficiary_account`. Kidili never holds the money, so there are **no payouts** and no holding account. |
| One bill pays one merchant | A bill has one `merchantCode`, so **one shop order = one bill**. A cart with two shops is two bills and two approvals (design §4.3). |
| Kidili is one "external system" on the gateway | Kidili gets its **own** client id, secret, key id, key pair and callback credentials from the gateway team. Until it has them it uses the ordering platform's (D-25, 2026-12-02). |
| Same gateway host as the Lipa merchant login | The UAT API host already reaches the gateway at `10.26.203.99:8444` (checked by the owner, 2026-11-18, for K6a.2). |

## 2. The gateway's endpoints

Four outbound calls and one inbound call. Paths and fields are exactly as the ordering platform
sends them.

| # | Call | Endpoint | Security | Used for |
|---|---|---|---|---|
| G1 | Create or update a bill | `POST {GW_BASE}/bills/create-or-update` | Encrypted envelope + `signature` header (§3) | Every shop order, once it is placed |
| G2 | Push (Jamii networks) | `POST {GW_PUSH_BASE}/bills/push-request` | Encrypted envelope + `signature` | Jamii Wallet and T-Pesa |
| G3 | Push (other networks) | `POST {GW_BASE}/bills/push-request-other-fsp` | Encrypted envelope + `signature` | M-Pesa, Mixx by Yas, Airtel Money, HaloPesa, Azam Pesa |
| G4 | Card checkout | `POST {CARD_BASE}/ecom/auth/generate_token`, then `POST {CARD_BASE}/ecom/payments/card_network` | Merchant code + API key → short-lived token in `Authorization` | Visa / Mastercard |
| G5 | Payment status | `POST {CARD_BASE}/ecom/payments/confirmation` | Same token as G4 | Card settlement (card has no callback); also the re-query for any bill (**To confirm**, Q-G4) |
| G7 | Bill status | `POST {GW_BASE}/bills/status` | Plain JSON, or the envelope when the gateway asks for it | Is a bill paid, whatever way it was paid (§4.5a) |
| G6 | Payment callback (inbound) | `POST {KIDILI_API}/api/v1/payments/callback` | Encrypted to **our** key + `signature` header with the **callback** secret | Push and bill payments (any channel the gateway settles) |

`GW_BASE` and `GW_PUSH_BASE` are the same host in the ordering platform's production
(`10.26.203.99:8444`), but they are configured separately there and stay separate in Kidili.
`CARD_BASE` is the KIMTANDAO selfcare host (`https://selfcare.kimtandao.co.tz/` in the ordering
platform), a different system from the bill gateway.

## 3. The signed, encrypted envelope (G1, G2, G3, G6)

The ordering platform's `PayloadCryptoService` builds and opens it. The same code serves both
directions; only whose key wraps the AES key changes.

### 3.1 Building a request (Kidili → gateway)

Steps, in this order (each one matters for the checksum and signature to agree):

1. Start from the business payload (§4).
2. Add `client_id` (Kidili's gateway client id) and `timestamp` (UTC Unix **seconds**).
3. `checksum` = lower-case hex **SHA-256** of the canonical JSON of the payload from step 2:
   keys sorted **recursively** (objects only; arrays keep their order), no spaces, slashes and
   non-ASCII characters **not** escaped (`http://…`, not `http:\/\/…`).
4. Add `checksum` to the payload. This is the plaintext.
5. Make a random 32-byte AES key and a random 16-byte IV.
   `ciphertext = AES-256-CBC(PKCS#7 padding)(json(plaintext))`.
6. `hmac = base64(HMAC-SHA256(key = aesKey, data = iv ‖ ciphertext))` (encrypt-then-MAC).
7. `key = base64(RSA-OAEP(aesKey))` with the **gateway's public key**, OAEP hash **SHA-256** and
   MGF1 hash **SHA-256**.
8. The body is the JSON packet:

   ```json
   { "kid": "<Kidili's key id>", "key": "<b64>", "payload": "<b64 ciphertext>", "iv": "<b64>", "hmac": "<b64>" }
   ```

9. Header `signature` = lower-case hex **HMAC-SHA256**(key = Kidili's client secret,
   data = `"{client_id}|{timestamp}|{payload}"`), where `payload` is the base64 ciphertext string
   from step 8, exactly as sent. Header `Content-Type: application/json`.

The gateway answers in **plain JSON** (not encrypted):
`{ "Status": 0, "Error": false, "Message": "…", "Data": { … } }`. `Status 0` and `Error false` mean
success; anything else is a refusal with `Message` (and sometimes `ErrorCode`) saying why.

### 3.2 Opening a callback (gateway → Kidili)

The gateway builds the same packet, but wraps the AES key with **Kidili's callback public key**
(which we give the gateway team), and signs with the **callback** client secret. Kidili opens it:

1. Check the envelope has `key`, `payload`, `iv`, `hmac`, all base64 (`kid` optional).
2. Unwrap the AES key with Kidili's **callback private key** (RSA-OAEP, SHA-256 / MGF1 SHA-256).
3. Recompute the HMAC over `iv ‖ ciphertext` and compare in **constant time**. Stop on mismatch.
4. AES-256-CBC decrypt, JSON-parse.
5. Verify the `signature` header: HMAC-SHA256(callback secret, `"{client_id}|{timestamp}|{payload}"`)
   with `client_id` and `timestamp` taken **from the decrypted body** (top level, or under `Data`),
   compared in constant time with the header value.
6. Verify `checksum` when present (canonical JSON of the decrypted body without `checksum`).
7. Check `timestamp` is within the replay window (300 s in the ordering platform).

**Why step 5 is the one that matters.** Kidili's callback public key is, by design, not secret.
Anyone holding it can build a packet that passes steps 1–4. The envelope gives **secrecy and
integrity, not authenticity**. Only the `signature` (a secret shared with the gateway) proves the
gateway sent it. The ordering platform lets this check be switched off by configuration; Kidili
must not (security doc §3, SP-01).

### 3.3 Node.js equivalents

All of this is in Node's built-in `node:crypto`; no new package is needed.

| Step | PHP in the ordering platform | Node in Kidili |
|---|---|---|
| RSA-OAEP SHA-256 | phpseclib3 `withPadding(ENCRYPTION_OAEP)->withHash('sha256')->withMGFHash('sha256')` | `publicEncrypt({ key, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, aesKey)`; `privateDecrypt` likewise. Node uses the OAEP hash for MGF1 too, which matches. |
| AES | `openssl_encrypt(…, 'AES-256-CBC', key, OPENSSL_RAW_DATA, iv)` | `createCipheriv('aes-256-cbc', key, iv)` (PKCS#7 by default) |
| HMAC | `hash_hmac('sha256', iv.ct, key, true)` then base64 | `createHmac('sha256', key).update(Buffer.concat([iv, ct])).digest('base64')` |
| Signature | `hash_hmac('sha256', "id|ts|payload", secret)` (hex) | `createHmac('sha256', secret).update(\`${id}\|${ts}\|${payload}\`).digest('hex')` |
| Compare | `hash_equals` | `timingSafeEqual` on equal-length buffers |
| Canonical JSON | recursive `ksort`, `json_encode(JSON_UNESCAPED_SLASHES \| JSON_UNESCAPED_UNICODE)` | recursive key sort, `JSON.stringify` (escapes neither) |

**Numbers in the checksum.** PHP writes a float `21000.0` as `21000.0`; JavaScript writes `21000`.
The ordering platform casts the bill amount to float. Kidili sends **whole shillings as integers**
everywhere, and the first UAT task is to prove the gateway accepts Kidili's checksum (Q-G2).

**Cross-language tests.** Before any call goes to the gateway, the Kidili envelope code is tested
against the ordering platform's PHP: a packet made by PHP opens in Node, and a packet made by Node
opens with PHP's `decryptPacket` (tracker P2.1). This is the cheapest way to catch a padding, hash
or encoding mismatch. **Done 2026-11-23:** `scripts/payments/php-envelope.php` runs the ordering
platform's own `PayloadCryptoService`, unchanged, with test keys; its packet is the fixture
`test/fixtures/jamii/php-callback.json`, and `jamii-envelope.spec.ts` opens it and agrees on the
signature and checksum. The other direction runs when `ORDERING_BACKEND_DIR` points at the ordering
repo's backend folder (passed 2026-11-23, PHP 8.0 with phpseclib 3.0.52).

### 3.4 Clock

The gateway checks `timestamp` against its own UTC clock and refuses a stale one with
**HTTP 401 `GEN-4001` "Request expired"**. The ordering team found the cause is always host clock
drift, never time zones (`GatewayClock`). Kidili sends the true UTC epoch, and the UAT and production
hosts must run NTP (chrony). The same clock checks the callback's replay window.

## 4. Payloads

### 4.1 G1 — Create or update a bill

Sent once per shop order, right after the order is placed (design §5.2). Calling it again with the
same `requestRefNo` updates the bill (used to retry a failed bill).

| Field | Ordering platform sends | Kidili sends |
|---|---|---|
| `jamiiSrvBillRef` | The order number | `KDL-<order number>` (the gateway answers with its own reference; §4.2) |
| `requestChannelID` | `BILL_GENERATOR_CHANNEL_ID` (1), a **number** | Kidili's channel id from the gateway team, a number |
| `requestRefNo` | `request_ref_no` or the order number | `KDL-<order number>` |
| `requestBillNo` | The order number | `KDL-<order number>` |
| `requestBillAmount` | `(float) order.total` | `orders.total_tzs` as an **integer** (items + the shop's delivery fee) |
| `extSystemCode` | `BILL_GENERATOR_EXT_SYSTEM_CODE` | Kidili's code from the gateway team |
| `billCurrency` | `TZS` | `TZS` |
| `requestApplicantName` | The customer's name | The buyer's display name (≤ 100 characters) |
| `requestDescription` | `Order ORD-…` | `Kidili order <number>` (no product names: they can hold personal data) |
| `requestBillExpiryDate` | now + 7 days, `Y-m-d H:i:s` | The order's payment deadline (design §5.4), `YYYY-MM-DD HH:mm:ss` in **East Africa Time** (**To confirm** which zone the gateway reads, Q-G3) |
| `isGvtService` | `false` | `false` |
| `requestedByCode` | `BILL_GENERATOR_REQUESTED_BY_CODE` | Kidili's code from the gateway team |
| `merchantCode` | The merchant's Lipa code | The **seller's Lipa code** (`sellers.lipa_code`) |
| `keyword` | `INSERT_BILL` | `INSERT_BILL` |
| `callback_url` | `PUSH_PAYMENT_CALLBACK_URL` | `JAMII_CALLBACK_URL` (G6) |
| `client_id`, `timestamp`, `checksum` | added by the signer (§3.1) | same |

Answer (as seen in the ordering platform's logs):

```json
{ "Status": 0, "Error": false, "Message": "…",
  "Data": { "QrPayload": "000201010212…", "jamiiSrvBillRef": "JL00AK56789A67", "transaction_id": "…" } }
```

Kidili stores `Data.jamiiSrvBillRef` as the bill's **gateway reference** (it is what G3, G4 and G5
need, and it differs from the reference we sent) and `Data.QrPayload` (a Tanzania QR string the
buyer can scan with any banking or wallet app). The ordering platform reads the reference under
either `jamiiSrvBillRef` or `JamiiSrvBillRef`; Kidili does the same.

A bill is **ready** only when the answer is HTTP 2xx, `Status 0` and a gateway reference is
present. Until then no payment can start. The ordering platform treats any HTTP 2xx as success;
Kidili also checks `Status` and `Error` (it is stricter on purpose).

### 4.2 G2 — Push for Jamii Wallet and T-Pesa

Field order as in the gateway's sample; the gateway refuses a body **with** a `service_code` or
**without** `charges` (HTTP 400 "Invalid request payload", ordering release 1.13.4–1.13.5).

```json
{
  "push_type": 1,
  "msisdn": "255754123456",
  "fsp_code": "501",
  "boq_ref_no": "KDL-2051",
  "utility_code": "<seller's Lipa code>",
  "beneficiary_account": "<seller's Lipa code>",
  "charges": 0,
  "amount": 21000,
  "message": "Ingiza PIN kulipia TSH 21000.00",
  "call_back_url": "<JAMII_CALLBACK_URL>",
  "client_id": "…",
  "timestamp": 1794563372
}
```

| Field | Meaning |
|---|---|
| `push_type` | `1` Jamii Wallet, `2` T-Pesa (the ordering platform's `payment_methods.push_type`) |
| `msisdn` | `255XXXXXXXXX`: `0754 123 456`, `+255754123456` and `754123456` all become `255754123456` (`PushPaymentService::normaliseMsisdn`) |
| `fsp_code` | `501` (configured) |
| `amount` | Whole shillings; the bill total |
| `message` | What the phone shows; Swahili, as the ordering platform sends it |

Success: HTTP 2xx (the ordering platform reads the gateway's `Message` for the text). The push
being **accepted** only means the prompt went out; the money is confirmed by the callback (G6).

### 4.3 G3 — Push for other networks

```json
{ "push_type": 1, "msisdn": "255754123456", "psp": "Mpesa", "jamii_srv_bill_ref": "JL00AK56789A67", "client_id": "…", "timestamp": 1794563372 }
```

| Kidili channel | `psp` |
|---|---|
| M-Pesa | `Mpesa` |
| Mixx by Yas (was Tigo Pesa) | `Tigo` |
| Airtel Money | `Airtel` |
| HaloPesa | `Halopesa` |
| Azam Pesa | `Azampesa` |

`push_type` is always `1` here. **No amount is sent**: the gateway charges the bill that
`jamii_srv_bill_ref` names, so the bill (G1) must be ready first. Success is HTTP 2xx **and**
`Status 0` **and** `Error false`; otherwise `Message` says why (for example "Invalid MSISDN format")
and Kidili shows it to the buyer.

### 4.4 G4 — Card checkout (Visa / Mastercard)

1. **Token.** `POST {CARD_BASE}/ecom/auth/generate_token` with
   `{ "merchant_code": "<CARD_MERCHANT_CODE>", "api_key": "<CARD_API_KEY>" }` →
   `{ "Status": 0, "Data": { "token": "…" } }`. The token lives **10 minutes**.
2. **Checkout.** `POST {CARD_BASE}/ecom/payments/card_network`, header `Authorization: <token>`
   (the token as is, **no** `Bearer ` prefix), body
   `{ "jamii_srv_bill_ref": "<gateway ref>", "eco_returnUrl": "<return URL>" }` →
   `{ "Status": 0, "Data": { "redirectURL": "https://…" } }`.
3. The buyer pays on the card network's **hosted page** at `redirectURL`. Card numbers never touch
   Kidili. The page sends the buyer back to `eco_returnUrl`.
4. On HTTP 401 the token has lapsed early: get a new one and retry **once**.

The token is the same for every buyer (it is minted with Kidili's merchant credentials). The ordering
platform caches one per customer in a table; Kidili keeps **one** token in Redis with a 9-minute
expiry (security doc SP-09).

### 4.5 G5 — Payment status (confirmation)

`POST {CARD_BASE}/ecom/payments/confirmation`, `Authorization: <token>`,
`{ "jamii_srv_bill_ref": "<gateway ref>" }` →

```json
{ "Status": 0, "Error": false, "Message": "…",
  "Data": { "IsPaid": true, "PaidChannel": "…", "PaymentRefNo": "…", "RequestBillNo": "…" } }
```

Paid means `Status 0`, `Error false` and `Data.IsPaid true`. A read only; it never changes the bill.

The ordering platform uses it only for card ("card has no callback"). Because it is keyed by the
bill and returns `PaidChannel`, it very likely answers for a bill paid any way. If the gateway team
confirms (Q-G4), Kidili uses it as the **status re-query** for every channel: before marking a push
as timed out, and in the reconciliation job (design §7.4).

### 4.5a G7 — Bill status

Found 2026-12-01 in the ordering platform's unreleased work (`BillRequestService::billStatus`,
`BillStatusChecker`). `POST {GW_BASE}/bills/status` with plain
`{ "jamiiSrvBillRef", "client_id", "timestamp" }`. A gateway that answers *Missing required fields: kid,
payload* gets the same request again, sealed and signed (§3.1). Answer:
`{ "Status": 0, "Error": false, "Data": { "JamiiSrvBillRef", "RequestBillAmount", "IsPaid", "PaidDate",
"PaymentRefNo", "PaidChannel", "PayerName", "PayerAccnt", … } }`.

Kidili asks G7 first and the card host (G5) only when G7 gives no answer and card is set up. The answer
must name the same bill, and `RequestBillAmount` must be ours or the payment is held (SP-05). The payer's
name and account are not kept.

### 4.6 G6 — The payment callback (inbound)

The gateway POSTs the encrypted packet (§3.2) to `callback_url` with a `signature` header
(`X-Signature` is also accepted by the ordering platform). Two shapes reach the ordering platform,
and Kidili accepts both:

**Enveloped (the gateway's own):**

```json
{ "Status": 0, "Message": "…", "Error": false,
  "Data": { "jamiiSrvBillRef": "JL00…", "paymentRefNno": "…", "resultMessage": "…", "resultCode": 0,
            "requestRefNo": "KDL-2051", "requestBillNo": "KDL-2051", "requestedByCode": "…",
            "merchantCode": "…", "extSystemCode": "…", "transactionId": "…", "amount": 21000,
            "client_id": "…", "timestamp": 1794563372 } }
```

`paymentRefNno` (two n's) is the gateway's spelling; the ordering platform also accepts
`paymentRefNo` and `payment_ref_no`. Kidili accepts all three.

**Flat (older, snake_case):** `status`, `payment_ref_no`, `request_ref_no`, `request_bill_no`,
`result_message`, `result_code`, `merchant_code`, `transaction_id`, `amount`, `timestamp`,
`checksum`.

How Kidili reads it (as `CallbackData` does, with the gaps closed):

| Kidili field | Read from (first present) |
|---|---|
| Callback reference (idempotency key) | `callback_ref_no`, `paymentRefNno` / `paymentRefNo` / `payment_ref_no`, `sales_ref_no`, `transactionId` |
| Bill reference | `requestRefNo` / `request_ref_no`, `requestBillNo` / `request_bill_no`, `boq_ref_no`, `order_number`, `jamiiSrvBillRef` |
| Outcome | An explicit text `status` or `result_status` (`SUCCESS`, `FAILED`, `PENDING`, …) wins; otherwise `Error true` → failed; `resultCode` / `Status` `0` → success, other → failed |
| Amount | `amount` (whole shillings) |
| Merchant | `merchantCode` / `merchant_code` |
| Provider transaction | `transactionId` / `transaction_id` |

Outcome words: success = `SUCCESS`, `SUCCESSFUL`, `COMPLETED`, `PAID`; failure = `FAILED`,
`FAILURE`, `CANCELLED`, `REJECTED`, `EXPIRED`; anything else (for example `PENDING`) is
**not final**: recorded, the attempt is not settled.

**Kidili's answer** (JSON):

| HTTP | Body | When |
|---|---|---|
| 200 | `{ "success": true, "status": "processed" }` | Applied |
| 200 | `{ "success": true, "status": "duplicate" }` | Already applied (same callback reference) |
| 400 | `{ "success": false, "error": "decryption_failed" }` | Bad key, HMAC or ciphertext |
| 401 | `{ "success": false, "error": "invalid_signature" }` | Signature, checksum or source address refused |
| 404 | `{ "success": false, "error": "payment_not_found" }` | No bill matches (recorded for review) |
| 409 | `{ "success": false, "error": "replay_detected" }` | Timestamp outside the window |
| 422 | `{ "success": false, "error": "validation_failed" }` | Envelope or decrypted fields invalid |
| 500 | `{ "success": false, "error": "internal_error" }` | Our fault; the gateway should retry (Q-G5) |

These are the ordering platform's codes, so the gateway team sees the same behaviour from both
systems. The error body never carries detail; the detail goes to Kidili's log.

## 5. Payment channels in Kidili

| Kidili code | Shown as | Call | Notes |
|---|---|---|---|
| `MPESA` | M-Pesa | G3 `Mpesa` | |
| `MIXX` | Mixx by Yas | G3 `Tigo` | |
| `AIRTEL` | Airtel Money | G3 `Airtel` | |
| `HALOPESA` | HaloPesa | G3 `Halopesa` | |
| `AZAMPESA` | Azam Pesa | G3 `Azampesa` | |
| `TPESA` | T-Pesa | G2 `push_type 2` | |
| `JAMII_WALLET` | Jamii Wallet | G2 `push_type 1` | |
| `CARD` | Visa / Mastercard | G4 + G5 | Hosted page; no callback |
| `QR` | Scan to pay | none (buyer scans `QrPayload`) | Passive: settled by G6 when the gateway calls back. Shown as a secondary option (design §5.3) |

The list the app shows comes from the API (`GET /payments/channels`), so a channel can be switched
off on the server without an app release. The owner's decision names push and card "for now"; QR
costs nothing extra because the bill already carries it.

## 6. Kidili configuration

All new environment variables, read and checked in `app-config.ts` like the rest (the API refuses to
start on a bad value). Files hold keys; the variables hold paths.

| Variable | Example / default | Notes |
|---|---|---|
| `PAYMENTS_PROVIDER` | `fake` (`off` in production) | `fake` (local, tests, and UAT until the gateway credentials arrive), `jamii`, or `off` (no payments: no channels, checkout answers 503). `fake` is refused in production |
| `FAKE_PAYMENT_DELAY_MS` | `3000` | How long the fake waits before it calls back (§11) |
| `PAYMENT_CHANNELS` | all | What `GET /payments/channels` offers (§5); CARD only when the card settings are set |
| `JAMII_STATUS_QUERY_ALL_CHANNELS` | `false` | Ask G5 about push and QR payments too, and reconcile hourly; only once Q-G4 is answered yes |
| `JAMII_GW_BASE_URL` | `http://10.26.203.99:8444` (the default: production) | G1, G3 |
| `JAMII_GW_PUSH_BASE_URL` | same | G2 |
| `JAMII_GW_CLIENT_ID`, `JAMII_GW_CLIENT_SECRET`, `JAMII_GW_KID` | from the gateway team | Kidili's own in the end (the ordering platform's for now, D-25); secret ≥ 32 characters |
| `JAMII_GW_PUBLIC_KEY_FILE` | `/run/secrets/jamii_gw_public.pem` | The gateway's public key |
| `JAMII_GW_CHANNEL_ID`, `JAMII_GW_EXT_SYSTEM_CODE`, `JAMII_GW_REQUESTED_BY_CODE` | from the gateway team | Bill fields |
| `JAMII_GW_FSP_CODE` | `501` | G2 |
| `JAMII_CALLBACK_URL` | `https://api.<domain>/api/v1/payments/callback` | Must be reachable **from the gateway's network** (Q-G1) |
| `JAMII_CALLBACK_CLIENT_ID`, `JAMII_CALLBACK_CLIENT_SECRET`, `JAMII_CALLBACK_KID` | from the gateway team | Separate from the outbound set |
| `JAMII_CALLBACK_PRIVATE_KEY_FILE` | `/run/secrets/jamii_callback_private.pem` | Ours; we give the gateway team the matching public key. Made with `npm run payments:callback-key -- <dir> <kid>` (RSA 3072, mode 0400) |
| `JAMII_CALLBACK_PREVIOUS_KID`, `JAMII_CALLBACK_PREVIOUS_PRIVATE_KEY_FILE` | empty | Only during a key rotation (security doc SP-10): the old key stays loaded until the gateway has switched |
| `JAMII_CALLBACK_ALLOWED_IPS` | the gateway's address(es) | **Required** when the provider is `jamii` (security doc SP-03) |
| `JAMII_CALLBACK_REPLAY_WINDOW_S` | `300` | Not switchable off |
| `CARD_GW_BASE_URL` | `https://selfcare.kimtandao.co.tz` (the default) | G4, G5; https required in production. The merchant code and API key are both set or neither (then no card, and no G5) |
| `CARD_GW_MERCHANT_CODE`, `CARD_GW_API_KEY` | from the gateway team | Kidili's own merchant code (**To confirm**, Q-G6) |
| `PAYMENT_RETURN_BASE_URL` | `PUBLIC_WEB_URL` + `/api/v1/pay/return` | The card page sends the buyer here (design §5.3); under `/api/v1` so it reaches the API through the same nginx location |

Unlike the ordering platform, there is **no** switch to turn signature, checksum or replay checks off.
For local work and tests the `fake` provider stands in, and a local **gateway stand-in** (a small
HTTP server in the e2e tests that decrypts, signs and calls back exactly as §3 says) exercises the
real adapter, as K6a.2 did for the Lipa login.

## 7. Logging

One `payments` logger context. Each call logs: which call (G1–G6), Kidili's reference, HTTP status,
the gateway's `Status`, `ErrorCode` and `Message`, and how long it took. Never logged: the client
secret, API key, card token, the envelope's `key`/`hmac`, the decrypted callback in full, or a
whole phone number (last three digits only). The ordering platform logs the full decrypted callback
(`callback-decrypted-payload-real-data`); Kidili does not (security doc SP-11). The masked request
and the gateway's answer are kept on the attempt row for the portal, as the ordering platform keeps
`push_response_message`.

## 8. How the adapter fits (summary)

TRD §19.4 already plans a `PaymentProvider` interface with a fake first. The calls above map onto
it like this (full design in design §8):

| Interface method | Fake provider | Jamii provider |
|---|---|---|
| `issueBill(order)` | Returns a made-up gateway ref and QR | G1 |
| `startPush(attempt)` | Accepts, then calls back after a few seconds with the outcome the test asks for (the test numbers …0000–…0003; any other number is paid) | G2 or G3 |
| `startCard(attempt, returnUrl)` | Returns a local page that says paid or failed | G4 |
| `queryStatus(bill)` | Returns what the fake recorded | G5 |
| `openCallback(req)` | Accepts the fake's unsigned test body (only when the provider is `fake`) | §3.2 |

There is no `requestPayout`: the seller is paid by the gateway directly.

## 9. Comparison with the ordering platform

What Kidili keeps, and what it does differently on purpose.

| Topic | Ordering platform | Kidili |
|---|---|---|
| Envelope, signature, checksum | `PayloadCryptoService` | Same algorithms, in `node:crypto`, tested against the PHP (§3.3) |
| Signature / checksum / replay checks | Each can be switched off by `.env` | Always on |
| Callback without a timestamp | Replay check skipped | Refused (`validation_failed`) |
| Source address allowlist | Empty means anyone | Required with the real provider |
| Amount from the callback | Logged on mismatch; the recorded amount is credited anyway | Must equal the bill; otherwise the payment is held for review and the order is not marked paid (design §6.3) |
| Merchant code from the callback | Not checked | Must equal the seller's Lipa code |
| A callback with no matching push | A payment is created from the order's balance | A `QR` attempt is created only when the bill is still awaiting payment and the amount matches |
| Card settlement | Only when the buyer's browser comes back and polls | Also a server job that queries G5 for open card attempts, so a buyer who never returns is still settled |
| Card token | Stored per customer in a database table | One token in Redis |
| Push resend | Reuses the payment row and sets its state back by hand | A new attempt row each time; the state machine is never bypassed |
| Payment states | Moved in PHP with a state machine class | Moved only by database procedures (ADR-003), with row locks |
| Real-time | Laravel Reverb, order events with cursor replay | Kidili's existing Socket.IO gateway (`user:<id>` rooms) and the same cursor-replay idea (design §7) |
| Delivery | A `deliveries` row with a status; no location; no events | Agents, pick-up, live location, handover code (design §9) |

## 10. Questions for the gateway team

To be answered before the real adapter goes to UAT (tracker P0.4). Until then, the fake provider.

| # | Question | Why it matters | Default if no answer |
|---|---|---|---|
| Q-G1 | Can the gateway reach Kidili's callback URL (UAT API on the public address, port 4011; later production behind nginx on 443)? The ordering platform's installer gives the production gateway a public HTTPS address and the UAT gateway an internal one (13 §4.1). From which source addresses? | No callback, no confirmed payment | Use G5 polling only (slower, still correct) |
| Q-G2 | How does the gateway compute the checksum: from the decrypted text as received, or re-serialised? How does it write numbers? | A mismatch refuses every call | Send integers only; test on UAT first |
| Q-G3 | Which time zone is `requestBillExpiryDate` read in? Does the gateway refuse payment after it? | Stock is reserved only until the deadline | East Africa Time |
| Q-G4 | Does `ecom/payments/confirmation` answer for a bill paid by push or QR, not only card? | It would be the status re-query for every channel | Use it for card only |
| Q-G5 | Does the gateway retry a callback that got a non-200 answer? How often, for how long? | Decides whether a 500 loses a payment | Reconciliation job (design §7.4) covers it |
| Q-G6 | Does Kidili get its own `CARD_GW_MERCHANT_CODE` and API key, or share one? Is the card fee charged to the seller? | Credentials and fees | Ask; no card on UAT until known |
| Q-G7 | Can a paid bill be pushed again? Does the gateway refuse a second payment of the same bill? | The double-charge guard | Kidili refuses a new push once a success is recorded, and checks G5 first |
| Q-G8 | Is there a refund call (full or part) for a bill? | Problems raised after payment (design §10) | The seller refunds outside Kidili; the portal records it |
| Q-G9 | Are there fees per payment, who pays them, and does the seller see the full bill amount? | Shown to sellers; D-22 commission later | Ask before production |
| Q-G10 | Will the gateway move to HTTPS on `10.26.203.99:8444`? | Headers and the signature travel in clear on HTTP | Accept on the private network for UAT; required before production (security doc §5) |
| Q-G11 | Does a callback come for each failed or cancelled prompt, or only for success? | Decides how a push times out | Time out after 3 minutes, then re-query |

## 11. As built (tracker P2, 2026-11-23)

| Piece | Where |
|---|---|
| Envelope, signature, canonical JSON, checksum (§3) | `backend/src/infrastructure/payments/jamii-envelope.ts` |
| Reading a callback, both shapes and every outcome word (§4.6); MSISDN normalising | `…/payments/callback-fields.ts` |
| The provider interface, typed errors (`ProviderRefused`, `ProviderUnavailable`, `CallbackRefused`) | `…/payments/payment-provider.ts` |
| G1–G5 and opening G6 (15 s timeouts, one card token in Redis renewed once on 401, a circuit breaker of 5 failures / 60 s per host, masked logs) | `…/payments/jamii-gateway.provider.ts` |
| The fake | `…/payments/fake-payment.provider.ts` |
| The callback, the card return page and the fake's test page | `backend/src/modules/payments/payment-callback.controller.ts` |
| A gateway stand-in that opens our packets with the gateway's test key and checks our signature and checksum | `backend/test/gateway-stand-in.ts`, used by `jamii-gateway.provider.spec.ts` and `test/payments-gateway.e2e-spec.ts` |

**The fake** (local, tests, UAT until the credentials arrive): a bill is ready at once (one whose
amount ends in 999 is refused, to test the retry). A push to a test number ending **0000** is refused
at once ("Invalid MSISDN format"), **0001** gets a FAILED callback, **0002** no callback (it times
out), **0003** a success for the wrong amount (held for an admin); **every other number is paid**,
each after `FAKE_PAYMENT_DELAY_MS`. (Until 2026-11-24 the last digit alone decided, so a tester's
own phone ending in 3 was held on the first device run.) Card opens a test page on the API with Pay and Fail; card has no callback,
so the result is found by G5 as with the real card host. The QR text carries the same page's
address; Pay there sends a callback, as a scan would. `GET /payments/channels` says `testMode: true`.
The callback route accepts the fake's plain body only from the machine itself.

**What the callback answers** is §4.6 exactly. Every check happens before the database is touched:
source address (401), envelope (422 for missing fields, 400 for a bad key, HMAC or ciphertext),
signature with `client_id` and `timestamp` from the decrypted body (401; also when `client_id` is not
the gateway's), checksum when present (401), timestamp within the window (409), references present
(422). The log line for a refusal names the reason and the source address; the answer never does.

**Not built yet:** the real gateway has not been called. The first UAT run checks Q-G1 (can it reach
us), Q-G2 (does it accept our checksum) and Q-G3 (the expiry's time zone) with a small payment.
