# UAT deployment (Plan task 2.16 / 4.7, UAT half)

The UAT stack runs on the **shared** host `41.59.227.223` (`UAT_SERVER_IP` in the repo-root `.env`),
alongside four unrelated projects. First deployed 2026-10-15.

| What | Where | Notes |
|---|---|---|
| API + share landing pages | `http://41.59.227.223:4011` | plain HTTP; OpenAPI at `/api/docs` (`NODE_ENV=uat`, so Swagger is on) |
| Admin portal | `https://41.59.227.223:4012` | **HTTPS, self-signed** — the browser warns once per session |
| Media (MinIO) | `http://41.59.227.223:4013` | public: phones PUT here and load the `.webp` variants and `video_720.mp4` |
| Postgres | `127.0.0.1:5433` on the host | localhost only; reach it with an SSH tunnel |
| MinIO console | `127.0.0.1:4014` on the host | tunnel |
| Mailpit (password-reset codes) | `127.0.0.1:8026` on the host | tunnel; no real email provider yet (Plan 5.0) |

Host layout, all under `/home/jamii-air` (**not** `/`, see "Disk" below):

```
/home/jamii-air
├── docker-compose.yml      ← deploy/uat/docker-compose.uat.yml
├── .env                    ← generated secrets, host-only, never committed
├── portal/                 ← admin/dist (static bundle)
├── postgres-init/          ← backend/docker/postgres/init/01-roles.sql
├── nginx/portal.conf       ← deploy/uat/portal.conf
├── nginx/certs/            ← self-signed portal.crt / portal.key (valid to 2029-01-17)
└── data/{postgres,redis,minio,mailpit}
```

## Three things about this host that the stack has to work around

**1. Disk — `/` is 95–98% full.** The root filesystem is 50 GB with ~3 GB free and is shared with four
other projects; `/home` is 42 GB and nearly empty. So **all state bind-mounts to `/home/jamii-air/data`**
and nothing is left in Docker named volumes. Do not `docker build` on this host: it would put a
builder image and npm cache on `/`. Build locally and ship the image (below). The owner has asked
that we do **not** prune other projects' images or build cache, even though ~24 GB is reclaimable.

**2. libseccomp 2.3.1 (2016) — modern images get EPERM.** CentOS 7's libseccomp does not recognise
the syscalls current images use, so Docker's seccomp filter denies them. PostgreSQL 18 dies during
initdb with `could not write to file "postmaster.pid": Operation not permitted`. Every service
therefore sets `security_opt: [seccomp=unconfined]`. This is scoped to our containers; drop it on a
host with libseccomp ≥ 2.5.

**3. The portal must be HTTPS and same-origin with the API.** `admin/src/api/client.ts` calls
`window.location.origin`, and the admin refresh cookie is `httpOnly; Secure; SameSite=Strict`
([admin-auth.controller.ts](../../backend/src/modules/admin/admin-auth.controller.ts)). A browser
will not store a `Secure` cookie over plain HTTP, so on `http://…` every page reload would sign you
out. nginx therefore terminates TLS with a self-signed certificate and reverse-proxies `/api` to the
API. No backend code was changed for UAT.

## Deploy / redeploy

Run from the repo root. `$PW` is `UAT_SSH_PASSWORD` from the repo-root `.env`; `plink`/`pscp` ship
with PuTTY (no `sshpass` on Windows).

```bash
# 1. Build both artefacts locally (never on the host — see Disk)
cd backend && npm run db:generate && docker build -t jamii-air-api:uat . && cd ..
# Since the R1 scope change the image installs ffmpeg for video (+~80 MB). Same image, same
# steps: build here, never on the host.
cd admin   && npm run build && cd ..

# 2. Ship the API image (~870 MB, ~170 MB gzipped)
docker save jamii-air-api:uat | gzip -1 > /tmp/api-uat.tar.gz
pscp -pw "$PW" /tmp/api-uat.tar.gz root@41.59.227.223:/home/jamii-air/
plink -ssh -pw "$PW" root@41.59.227.223 \
  "cd /home/jamii-air && docker load -i api-uat.tar.gz && rm -f api-uat.tar.gz"

# 3. Ship the portal bundle and any changed config
pscp -pw "$PW" -r admin/dist/* root@41.59.227.223:/home/jamii-air/portal/
pscp -pw "$PW" deploy/uat/docker-compose.uat.yml root@41.59.227.223:/home/jamii-air/docker-compose.yml
pscp -pw "$PW" deploy/uat/portal.conf root@41.59.227.223:/home/jamii-air/nginx/portal.conf

# 4. Migrations run from here over a tunnel, so the heavy `migrator` image never reaches the host
plink -ssh -pw "$PW" -N -L 15433:127.0.0.1:5433 root@41.59.227.223 &
cd backend
MIGRATION_DATABASE_URL="postgresql://jamii_owner:<JAMII_OWNER_PASSWORD>@127.0.0.1:15433/jamii_air" \
  npx prisma migrate deploy
cd ..

# 5. Restart
plink -ssh -pw "$PW" root@41.59.227.223 \
  "cd /home/jamii-air && docker compose up -d && docker compose ps"
```

First install only, after the database is migrated:

```bash
# over the same tunnel, as the runtime role, exactly as the API connects
DATABASE_URL="postgresql://jamii_app:<JAMII_APP_PASSWORD>@127.0.0.1:15433/jamii_air" \
  npm run admin:bootstrap -- --email you@example.com --name "Your Name"
```

It prints a temporary password once. Sign in at `https://41.59.227.223:4012`, set up 2FA against
the QR code, change the password, then create invite codes under **Invites**.

## Smoke test (all run from a laptop, over the public internet)

```bash
curl    http://41.59.227.223:4011/api/v1/health/live     # {"status":"ok"}
curl    http://41.59.227.223:4011/api/v1/health/ready    # {"status":"ok"}
curl -k https://41.59.227.223:4012/api/v1/health/live     # portal's /api proxy
curl    http://41.59.227.223:4013/minio/health/live       # 200
```

Verified end to end on 2026-10-15: register with an invite code → log in → upload intent →
PUT the photo to the presigned URL → create post → worker published it (blurhash + 600×600 webp
variants) → feed → share landing page. The `.webp` variant is readable without auth (200) and the
original is **not** (403), which is the intended policy.

## Redeploying (done twenty-two times: 2026-10-15, 2026-10-16, 2026-10-19, 2026-10-22, 2026-10-27, 2026-11-01, 2026-11-03, 2026-11-04 three times, 2026-11-09, 2026-11-18, 2026-11-19, 2026-11-20 twice, 2026-11-24 twice, 2026-12-01, 2026-12-02 three times, 2026-12-03)

The 2026-12-03 run shipped **K6 P8** (`db863f6`, `5f7c971`): receipts as PDFs behind a signed 10-minute link, the seller's Sales summary and Transactions, the seller told of a new order at checkout. **Database first:** dump `backup-pre-p8-20261203.dump` (898 KB, 0600); `k_shop_sales` over the tunnel (functions only: `fn_get_orders` dropped and created again with two more arguments, both defaulted, and two more columns, so the old API's six-argument call kept working; `fn_get_shop_summary` new); drift 257; the old API answered ready after it. Migration checked byte for byte against `git show HEAD:` (LF). **API:** no dependency or `Dockerfile` change, so the dist delta (853 KB gzipped); image config identical; rollback is now `jamii-air-api:uat-prev-20261203`, `uat-prev-20261202b` removed. Only `api` and `worker` recreated, healthy in 21 s; worker on `provider: jamii`; no errors in the API log. **Checked:** smoke test green; 179 paths with `/me/sales` and `/orders/{id}/receipt-link`, both 401 without a session; `GET /receipts/<bad link>` is a plain-text 404 in English and Swahili. `/` 1.2 GB free before, 1.1 GB after. **Portal:** unchanged. **App:** EAS Update [33e7584c](https://expo.dev/accounts/bmachumu/projects/jamii-air/updates/33e7584c-dfb0-412d-b57a-da678cf75e88) on `preview`, runtime 1.0.1, from `5f7c971`; bundle checked for the UAT URL. Not yet tried on a phone: device checks K6.o–K6.r.

The third 2026-12-02 run shipped **P7.10** (`16e5046`): buyers were stuck on *A payment is already waiting on your phone* when a prompt never arrived. The same checkout again now returns the waiting order, and **Send again** opens after 15 s instead of 60 s. **Database:** dump `backup-pre-p710-20261202.dump` (0600); `k_payment_resend` over the tunnel (two functions; the old API passes its own 60 s wait, so it kept working until the restart); drift 256. **API:** dist delta (838 KB gzipped), run as a script file; image config identical; rollback is now `jamii-air-api:uat-prev-20261202b`, `uat-prev-20261202` removed. Only `api` and `worker` recreated, healthy in 12 s; worker on `provider: jamii`. Smoke test green; 177 paths; `/checkout` 401 without a session. `/` 1.2 GB free before and after. **Portal:** unchanged. **App:** EAS Update [2551e3bc](https://expo.dev/accounts/bmachumu/projects/jamii-air/updates/2551e3bc-9eb8-4bfd-b35f-f534d2078e9f) on `preview`, runtime 1.0.1, also carrying `7556e44` (who gets the buyer's details at checkout; Swahili payment screens); bundle checked for the UAT URL.

The second 2026-12-02 run shipped **payment settings in the portal** and the G7 fix (`fcd6df7`; Schema §33, doc 13 §6). Earlier that morning, by hand on the host: `JAMII_CALLBACK_ALLOWED_IPS='10.26.203.99,41.59.225.34'` (the gateway's callback came from `41.59.225.34` and was refused) and `JAMII_STATUS_QUERY_ALL_CHANNELS='true'` (backup `.env.bak-20261202b`); order #1006's deadline moved an hour by hand while its payment was unrecorded, then settled by the hourly status check. **Database:** dump `backup-pre-p79-20261202.dump`; `k_payment_settings` over the tunnel (one table, two functions); drift 256. **API:** dist delta, image config identical; rollback still `uat-prev-20261202`. **Portal:** bundle `index-COPbxNRj.js` with *Payment settings*; three stale assets removed. Smoke test green; 177 paths; `/admin/payment-settings` 401 without a session. The portal's address list is empty, so the host `.env` list is in force until a super-admin saves one there. Gotcha: `taskkill //IM plink.exe` after a migration also ends a log watch that runs over plink.

The 2026-12-02 run shipped **K6 P7** (payment review, from `1692be4`) and **switched UAT to the real payment gateway** (`PAYMENTS_PROVIDER=jamii`, the ordering platform's production credentials, D-25): **payments here are real money**. **Database first:** `pg_dump -Fc` at `/home/jamii-air/backup-pre-p7-20261202.dump` (839 KB, mode 600); then `k_payments_review` over the tunnel (functions only, the old API ready throughout). It was first applied with CRLF line endings (switching branches rewrote the files, autocrlf), which the drift check caught; the same functions were applied again with LF and the migration's recorded checksum set to git's, in one transaction; `db:drift-check` then passed: 254 functions. **After any branch switch or stash, compare the files with `git show HEAD:…` in Python before shipping: `grep $'\r'` in Git Bash reports 0 for a CRLF file.** **API:** dist-only delta; image config identical; rollback tag `jamii-air-api:uat-prev-20261202`, `uat-prev-20261201` removed. First deployed on the fake (healthy), then switched. **Host settings:** the `PAYMENTS_PROVIDER`, `JAMII_*` and `CARD_*` lines appended to `.env`; `/home/jamii-air/secrets` (0750 root:1000) holds the gateway's public key and the callback private key (0400, uid 1000). `.env` was world-readable (0644) and is now 0600; backups `.env.bak-20261202` (0600), `docker-compose.yml.bak-20261202`. Compare the running values with the file by hash, never by printing them. **Checked:** smoke test green; 176 paths; `/payments` 401 without a session; an unsigned callback 401, its true source address in the log; from inside `jamii-uat-api` the gateway answers *Bill not found* to a made-up bill and the card host issues a token (its status answer for that bill is *error has occurred*). The host reaches the gateway from `10.0.3.3`. `/` 1.3 GB free before and after. **Portal:** unchanged. App half: EAS Update [0be93ef9](https://expo.dev/accounts/bmachumu/projects/jamii-air/updates/0be93ef9-9eb3-43c7-81fd-e23192df7b8e) on `preview`, runtime 1.0.1, bundle checked for the UAT URL. **Back to the fake:** set `PAYMENTS_PROVIDER=fake` (or `off`) in the host `.env` and `docker compose up -d api worker`. No bill or push has been sent yet: the first real order proves the bill, the push, the callback and its source address (13 §4.2).

The 2026-12-01 run shipped **I.11** (a super-admin sets a user's or another admin's password), built from `aa95d78`. **Database first:** `pg_dump -Fc` kept at `/home/jamii-air/backup-pre-i11-20261201.dump` (853 KB, mode 600); then `i_set_password_enums` and `i_set_password` over the tunnel (additive: one enum value, two functions), the old API answering ready after them; `db:drift-check` against UAT: 251 functions. **API:** no dependency or `Dockerfile` change, so the `dist`-only delta (822 KB gzipped); image config identical before and after; rollback tag is now `jamii-air-api:uat-prev-20261201`, `uat-prev-20261124b` removed. **Compose:** `ADMIN_SET_PASSWORDS` is passed to `api` and `worker`, default `true` here; to switch it off, `ADMIN_SET_PASSWORDS=false` in the host `.env` and `docker compose up -d api worker`. Nothing was added to the host `.env`. Backup `docker-compose.yml.bak-20261201`. **Portal:** two stale assets removed, the served `index-DTQ1ge4w.js` has *Set a new password*. Smoke test green; the running spec has 175 paths; both password routes are 401 without a session; `ADMIN_SET_PASSWORDS=true` in the running container. `/` had 1.3 GB free before and after. No app change, so no EAS Update. Not exercised signed in as a super-admin on UAT: that is portal check I.g. Gotcha: a backgrounded `plink -N` tunnel outlives a `kill` of its bash wrapper and holds any pipe open, so redirect the migration script to a file rather than piping it to `tail`, and end the tunnel with `taskkill`.

The second 2026-11-24 run shipped the **pay fix** from the first device run (`5c69526`): the fake pays every number except the test numbers ending 0000–0003, and the app shows the bill before paying. Only backend source changed (no dependency, `Dockerfile`, migration, compose or portal change), so the `dist`-only delta (800 KB gzipped) over `uat-prev-20261124b` (the image it replaced, kept as the rollback; the `uat-prev-20261124` tag was removed). **Run the host side as a script file** (`pscp` it, then `plink … sh delta.sh`): passed inline from Windows PowerShell, the double quotes inside `--change 'ENTRYPOINT ["docker-entrypoint.sh"]'` are stripped and the image gets a shell-form entrypoint. That happened once here, was caught by `docker image inspect` before any restart, and the bad image was removed by its id (no pruning). Image config identical before and after (user `node`, entrypoint, command, workdir, healthcheck), one layer more. Only `api` and `worker` were recreated; the API was healthy within 26 s. Smoke test green (live, ready, the portal's proxy; `/payments/channels` 401 without a session, an unsigned callback 401). `/` stayed at 1.4 GB free. App half: EAS Update [b5210e8e](https://expo.dev/accounts/bmachumu/projects/jamii-air/updates/b5210e8e-faf4-4c8f-abfb-a68b0fc03c84) on `preview`, runtime 1.0.1, bundle checked for the UAT URL. Orders #1001 and #1002 stay *held* until an admin resolves them in the portal.

The 2026-11-24 run shipped Kidili **K6 cart, payments and delivery** (tracker P6.1) with the **fake payment provider**: no money moves; test numbers decide the outcome (ending 0000 refused, 0001 fails, 0002 no answer, 0003 wrong amount → held; any other number is paid; until the same day's fix the last digit alone decided, so a real number ending in 3 was held), and card and QR use the fake's test page on this API. **Database first:** a `pg_dump -Fc` of `jamii_air` was kept at `/home/jamii-air/backup-pre-k6-20261124.dump` (654 KB) as the rollback for the schema (UAT has no backups); then `k_orders_enums`, `k_orders`, `k_orders_fixes`, `k_orders_notifications`, `k_payments_reconcile` over the tunnel, before the restart (the changed procedures, `fn_get_notifications` and `fn_get_push_payload`, only gained a column, and the old API answered ready throughout); `db:drift-check` against UAT: 249 functions. **API:** one production package was added since the deployed `dee4f0b` (`@socket.io/redis-emitter` 5.1.0, with its own `debug`), none changed or removed, so the delta again: `dist/`, `package.json`, `package-lock.json` and `node_modules/@socket.io/redis-emitter` (935 KB gzipped) over a container of the running image; image config identical before and after; inside the new image the emitter loads and `dist/modules/payments` is there. **Compose:** `PAYMENTS_PROVIDER` (default `fake`), `FAKE_PAYMENT_DELAY_MS` (3000) and `PAYMENT_CHANNELS` (empty = all) are now passed to `api` and `worker`; to switch paying off, `PAYMENTS_PROVIDER=off` in the host `.env` and `docker compose up -d api worker`. Nothing was added to the host `.env`: `NODE_ENV=uat` already defaults to the fake, the handover code reuses `AUTH_CODE_SECRET` and `ADMIN_TOTP_KEY`, and the card return page is `PUBLIC_WEB_URL/api/v1/pay/return`. Backup `docker-compose.yml.bak-20261124`. Only `api` and `worker` were recreated; the API was healthy within half a minute and the worker registered its 4 payment tasks (`provider: fake`) beside the 11 maintenance tasks. Rollback tag is now `jamii-air-api:uat-prev-20261124`; `uat-prev-20261120` was removed. Smoke test green; the running spec has 173 paths (cart, checkout, orders, payments, deliveries, admin orders and payments); `/payments/channels` is 401 without a session, an unsigned `POST /payments/callback` is 401, the card return page is 200 HTML. **Portal:** built from `6ead8b0`; the three old assets removed (`index-9o2t-wpT.js`, `index-p3ptPTpx.css`, `TrendChart-Dj79wckl.js`; none in the new bundle); the served `index-Bju4Ipqp.js` has Orders, Payments and the *Payments waiting for review* tile; `TrendChart-XAAFrYmn.js` 200; `/api/v1/admin/payments` through the portal is 401 without a session. `/` had 1.4 GB free before and after. **App:** EAS Update [65324e02](https://expo.dev/accounts/bmachumu/projects/jamii-air/updates/65324e02-f873-4836-a35b-86870d37c0da) on `preview`, runtime 1.0.1, from `6ead8b0` plus this compose change, bundle checked for the UAT URL. The real gateway waits for Kidili's own credentials (tracker P0.2–P0.4, P6.2).

The second 2026-11-20 run shipped **I.10** (the sign-in page with a picture, white content pages). **Portal only:** `backend/` and `deploy/` unchanged, so no image, no migrations, no restart. The bundle was built from `0358ed2` and uploaded, and the three old assets were removed (`index-DWp2inBX.js`, `index-M5kr7zJI.css`, `TrendChart-CLB9dDsO.js`; none of them is in the new bundle). Checked: the served `index.html` names `index-9o2t-wpT.js`, which has the new sign-in text; `TrendChart-Dj79wckl.js` answers 200; the portal's `/api` health is ok. `/` had 1.5 GB free (untouched: the portal is on `/home`).

**Setting a tester's password by hand (owner's request, 2026-11-20).** There was no admin password reset then (since 2026-12-01 use the portal: Users → the person → *Set a new password*), so the owner's request to reset an app account's password was done directly in the database. Hash the password **locally** with the API's Argon2id settings (`memoryCost 19456`, `timeCost 2`, `parallelism 1`, as in `password-hasher.ts`) so the plain password never reaches the host. Then do what `fn_reset_password` does: `UPDATE users SET password_hash = …, password_changed_at = now()`, revoke the user's live `refresh_tokens` and delete their `device_push_tokens`. Write the SQL to a file, copy it to `/home/jamii-air`, run it with `docker exec -i jamii-uat-postgres sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d jamii_air' < file`, then delete the file on both sides. Check with `POST /api/v1/auth/login` (`identifier` + `password`: 200 for the new password, 401 for a wrong one), and revoke the session that check opens. Done for `@baraka`; the password went to the owner, never into the repository.

The 2026-11-20 run shipped **I.8** (the portal in the Kidili look, lists that show their data) and **I.9** (admin sign-in without the authenticator code, for now). Backend dependencies, `Dockerfile` and migrations unchanged, so the `dist`-only delta again (618 KB gzipped); image config identical before and after. Rollback tag is now `jamii-air-api:uat-prev-20261120`; `uat-prev-20261119` was removed. **Host settings:** `ADMIN_TOTP_REQUIRED=false` added to `/home/jamii-air/.env` (the compose file passes it to `api` and `worker`, default `true`); backups `.env.bak-20261120`, `docker-compose.yml.bak-20261120`, `nginx/portal.conf.bak-20261120`. To require 2FA again: delete that line and `docker compose up -d api worker`. An admin who never set up an authenticator still does once (the database insists). **Portal:** `portal.conf` now sends `Cache-Control: no-cache` on `index.html` (the hashed assets keep their one-year cache), so a browser always picks up a new bundle after a deploy; nginx tested and reloaded in place. Three stale assets removed; the bundle now carries the self-hosted Nunito fonts (`font/woff2`, 200). Only `api` and `worker` were recreated; the API was healthy within half a minute. Checked: smoke test green; the running spec has 132 paths and `AdminLoginStep` has `session` with `challengeToken` optional; inside `jamii-uat-api` `ADMIN_TOTP_REQUIRED=false`, `NODE_ENV=uat` and the new sign-in code; a wrong password is still 401; the served bundle is the new one (`index-DWp2inBX.js`) and has the one-step sign-in and the new report queue; `TrendChart` loads. `/` had 1.6 GB free before and 1.5 GB after.

The 2026-11-19 run shipped **I.7**: a chat photo keeps its caption (`POST /chats/messages` no longer drops `body` for PHOTO). Only backend source changed: no dependency, `Dockerfile`, migration, compose or portal change, so it was the `dist`-only delta (618 KB gzipped), image config identical before and after, and only `api` and `worker` were recreated. Rollback tag is now `jamii-air-api:uat-prev-20261119`; `uat-prev-20261118` was removed. Smoke test green; the running spec has 132 paths and describes the caption. `/` had 1.6 GB free before and after. App half: EAS Update [fae348db](https://expo.dev/accounts/bmachumu/projects/jamii-air/updates/fae348db-47a4-413d-acbe-ae90124e85df) on `preview`, runtime 1.0.1, from `e0d463f`, bundle checked for the UAT URL.

The 2026-11-18 run shipped Kidili **K6b catalogue** (products, Shops tab, portal Products) and **K6a.2** (Apply to sell signs in to the applicant's Lipa merchant account first). Backend dependencies and the `Dockerfile` were unchanged since 2026-11-09, so it was the `dist`-only delta again (618 KB gzipped); image config identical before and after. Rollback tag is now `jamii-air-api:uat-prev-20261118`; `uat-prev-20261109` was removed. **New host setting:** `LIPA_MERCHANT_SHOP_AUTH` (the Lipa merchant login, a private `10.26.x` address) was added to `/home/jamii-air/.env`, and the compose file passes it to the API (backups `.env.bak-20261118`, `docker-compose.yml.bak-20261118`). The owner checked the route first (`telnet 10.26.203.99 8444` connected); after the restart a `fetch` from inside `jamii-uat-api` with a made-up Lipa code got Lipa's own refusal (HTTP 400, `UNK-5031`), so the API reaches it. Never send a real Lipa password through a command on the host. Migrations `k_products_enums`, `k_products`, `k_lipa_merchant` ran over the tunnel before the restart (`k_lipa_merchant` replaces `fn_submit_seller_application` with a longer signature, so in the minute before the restart the old API could not submit an application; nothing else broke). `db:drift-check` against UAT: 189 functions. Only `api` and `worker` were recreated; the API went healthy within the minute. Smoke test green; the running spec has 132 paths, `POST /sellers/merchant-check` answers 401 without a session. Portal: the three old assets removed (none in the new bundle); the served bundle has the *Lipa merchant* card and Products; `TrendChart` loads. `/` had 561 MB free before and 1.7 GB after (other projects freed space meanwhile). App half: EAS Update [8e91093f](https://expo.dev/accounts/bmachumu/projects/jamii-air/updates/8e91093f-f138-461f-ac51-9989a6330baf) on `preview`, runtime 1.0.1, published from `main` (`337ae94`), bundle checked for the UAT URL.

The 2026-11-09 run shipped **I.2, icons instead of emoji**: push text in words, the Swagger summaries, and the portal (back links, verified mark, empty report queue). Only backend source had changed: no dependency, `Dockerfile`, migration or compose change. So it was the `dist`-only delta (570 KB gzipped), with the image config identical before and after, and no migrations. The local `docker build` failed once at `apk add ffmpeg` (a network error) and passed on the retry. Rollback tag is now `jamii-air-api:uat-prev-20261109`; `uat-prev-20261104b` was removed. Only `api` and `worker` were recreated; the API went healthy within the minute. Smoke test green; the running spec has 120 paths and the four "Super admin only" summaries. Portal: the three old assets were removed (none was in the new bundle); the served bundle has the new text; `TrendChart` loads. `/` had 764 MB free before and 756 MB after. App half: EAS Update [cfd234a7](https://expo.dev/accounts/bmachumu/projects/jamii-air/updates/cfd234a7-2743-4164-8575-a7e736856545) on `preview`, runtime 1.0.1, bundle checked for the UAT URL; then a new `preview` APK for new testers (EAS [3ce8a1b1](https://expo.dev/accounts/bmachumu/projects/jamii-air/builds/3ce8a1b1-2c79-4212-b11a-aa7b5cff6138), 1.0.1, from 865d216).

The third 2026-11-04 run shipped the rest of Kidili **K6a sellers**: the app screens and the
portal's Seller applications. **Portal and app only:** `backend/` and `deploy/` had not changed since
the second run (whose image already served the 9 seller paths), so no image, no migrations and no
restart. Portal: built from the commit, uploaded, and the three old assets removed (all three were
absent from the new bundle). Smoke test green; the served bundle has the new page; the seller
endpoint answers 401 without a session through the portal. `/` had 948 MB free (untouched: the
portal is on `/home`). App half: EAS Update [015e46fe](https://expo.dev/accounts/bmachumu/projects/jamii-air/updates/015e46fe-4132-40b8-95d6-4fdb3bbb5e3d) on `preview`, runtime 1.0.1,
bundle checked for the UAT URL. Rollback tag unchanged (`jamii-air-api:uat-prev-20261104b`).

The second 2026-11-04 run shipped Kidili **K4 Udaku rooms** (all four layers) and the server half of
**K6a sellers** (database and API; no app screen uses it yet). Backend dependencies, the
`Dockerfile` and the compose file were unchanged since the first run that day, so it was the
`dist`-only delta again (570 KB gzipped); image config identical before and after; `rooms` and
`sellers` present in the new `dist`. Rollback tag is now `jamii-air-api:uat-prev-20261104b` (the
image of the morning's run); `uat-prev-20261104` was removed. Migrations `k_rooms_enums`,
`k_rooms`, `k_sellers_enums`, `k_sellers` ran over the tunnel **before** the restart (every
changed procedure keeps or extends its columns, so the old API kept answering).
`db:drift-check` against UAT: 171 functions. Only `api` and `worker` were recreated; the worker
registered its 11 tasks. Smoke test green; the running spec has 120 paths (33 for rooms and
sellers); `/r/:id` serves the landing page. Portal: the three old assets replaced (none of the new
bundle's removed). `/` was 979 MB free before and 969 MB after. App half: EAS Update [e1c1ce6e](https://expo.dev/accounts/bmachumu/projects/jamii-air/updates/e1c1ce6e-bcf4-4b43-894c-217e94397d09) on
`preview`, runtime 1.0.1, bundle checked for the UAT URL.

The 2026-11-04 run shipped Kidili **K3 Stories** and **K5 Chat** (with the live gateway), K2.7 and
I.1. **The backend's dependencies changed this time** (the Socket.IO packages), but only by adding
25 packages — none changed or removed against the deployed lockfile — and the `Dockerfile` had
not changed, so the delta still worked, now carrying more than `dist`: the image was built
locally, and `dist/`, `package.json`, `package-lock.json` and the new `node_modules` folders
(`@nestjs/websockets`, `@nestjs/platform-socket.io`, `@socket.io/*`, `@types/cors`, `@types/ws`,
`socket.io*`, `engine.io*`, `ws`, `base64id`, `notepack.io`, `object-hash`, `uid2`) were taken out of
it — **1.1 MB gzipped** — and copied over a container of the running image (`docker cp
build-delta/. jamii-api-delta:/app`) before the usual `docker commit`. Work out the list by
comparing the deployed commit's `backend/package-lock.json` with the new one (production packages
only); **if anything was changed or removed, ship the full image instead.** Before restarting,
`node -e "require('@nestjs/platform-socket.io'); …"` inside the new image proved the packages load.
Image config identical before and after. Rollback tag is now `jamii-air-api:uat-prev-20261104`;
`uat-prev-20261103` was removed. Migrations `k_stories_enums`, `k_stories`, `k_chat_enums`,
`k_chat` ran over the tunnel **before** the restart (the running API kept answering: every changed
procedure keeps or extends its columns). `db:drift-check` against UAT: 129 functions. The worker
registered 11 maintenance tasks (`expire-stories` is new). **The gateway needs no proxy change
here**: phones reach the API on :4011 directly; checked from outside with a Socket.IO client — the
WebSocket upgraded and a bad token got `auth.failed`. `/` was 1003 MB free before and 991 MB after.
App half: EAS Update [fcad203f](https://expo.dev/accounts/bmachumu/projects/jamii-air/updates/fcad203f-0947-404d-9f69-09766950affe) on `preview`, runtime 1.0.1, bundle checked for the UAT URL.
**Portal assets:** the old rule below removed the *new* `TrendChart` chunk too — it is loaded by the
main script, not named in `index.html` — and it was put back from the bundle within the minute.
Remove only what is **not in the new bundle**.


The 2026-11-03 run shipped Kidili K2 (The Ocean, views on the portal's post detail), the owner
having asked for it before K1's device checks. Same delta as 2026-11-01 (backend dependencies and
`Dockerfile` unchanged since): `dist/` 364 KB gzipped; image config (user, entrypoint, command,
workdir, healthcheck) compared before and after and identical. Rollback tag is now
`jamii-air-api:uat-prev-20261103`; `uat-prev-20261027` was removed (our own, shared layers). The
migrations `k_ocean` and `k_admin_post_views` ran over the tunnel **before** the restart — the old
API kept working: `k_ocean` only adds, and `fn_admin_get_post` is dropped and recreated in one
transaction with a superset of its columns. `db:drift-check` against UAT: 107 functions. Only
`api` and `worker` were recreated. Smoke test green; the running spec has `/ocean` and
`/posts/{id}/view`. Portal: two stale assets removed. `/` stayed at 1.1 GB free. App half: EAS
Update `df7674b4` on `preview`, runtime 1.0.1, bundle checked for the UAT URL.

The 2026-11-01 run shipped Kidili K1.5 and K1.6 (saved posts; Kidili in pushes, emails, the share
page and the portal). **`/` had only 1.2 GB free (98%)** — other projects grew; ours logs a few MB.
The fresh image shared no layers with the running one (`node:24-alpine` had moved on), so a full
`docker load` meant ~830 MB of layers plus its temporary unpacked copy on `/`: too close to
filling the disk. Backend `package*.json` and the `Dockerfile` had not changed since 2026-10-27,
so only `dist/` was new, and the image was updated **as a delta on the host**:

```bash
# locally: take dist out of the freshly built image (≈ 350 KB gzipped) and ship it
cid=$(docker create jamii-air-api:uat) && docker cp $cid:/app/dist ./dist-out/ && docker rm $cid
tar -czf api-dist.tgz -C dist-out dist && pscp ... api-dist.tgz root@HOST:/home/jamii-air/
# on the host: keep the old tag as rollback (no extra space: same layers), then
docker tag jamii-air-api:uat jamii-air-api:uat-prev-YYYYMMDD
docker run --name jamii-api-delta --user root --entrypoint sh --security-opt seccomp=unconfined   jamii-air-api:uat -c 'rm -rf /app/dist && mkdir /app/dist'
docker cp build-dist/dist/. jamii-api-delta:/app/dist
docker commit --change 'USER node' --change 'ENTRYPOINT ["docker-entrypoint.sh"]'   --change 'CMD ["node", "dist/main.js"]' jamii-api-delta jamii-air-api:uat
docker rm jamii-api-delta
```

One 3 MB layer; `docker image inspect` showed the same user, entrypoint, command, workdir and
healthcheck as before. **Use it only when the dependencies and the Dockerfile are unchanged**;
otherwise ship the full image and make room first. Rollback: `docker tag
jamii-air-api:uat-prev-20261027 jamii-air-api:uat && docker compose up -d`. The migration
`k_saved_posts` ran over the tunnel (the old API kept working: the two changed procedures only
gained a column), and `db:drift-check` passed (105 functions). `MAIL_FROM` in the host `.env` was
`Jamii Air <onboarding@resend.dev>` — Resend is live — and now reads `Kidili <…>` (backup
`.env.bak-20261101`, likewise `docker-compose.yml.bak-20261101`). Portal: three stale assets
removed. `/` ended at 1.1 GB free. The app half is the K1.7 `preview` APK, installed after this.

The 2026-10-27 run shipped private accounts (increment A, epic P): API image, the two migrations
`a_private_enums` and `a_private_accounts` over the tunnel, and the portal. Every changed procedure
returns a superset of its old columns, so the API still running on the old image kept working in
the minute between migrating and restarting. `npm run db:drift-check` was run against UAT through
the same tunnel (102 functions match). Two stale portal chunks removed, the superseded image removed;
`/` stayed at 2.9 GB free. The app half went out afterwards as an EAS Update — in that order,
because the new app reads a profile without `canSeeContent` as private.

The 2026-10-22 run shipped the security review (Plan 5.4, [doc 09](../../docs/09-security-review.md)):
log scrubbing, Prisma 7.10.1 and `TRUST_PROXY`. API image only — no migrations, portal unchanged.
Before setting `TRUST_PROXY`, the host was checked: `iptables -t nat -L DOCKER -n` shows a `DNAT`
rule for `:4011`, so clients reach the API with their own address. It is set to this stack's Docker
network only (`192.168.112.0/20`, from `docker network inspect jamii-air-uat_default`), which is
where the portal's nginx lives. Checked from outside: a failed log-in sent directly and one sent
through the portal used **one** rate-limit counter (`X-RateLimit-Remaining` 9 → 8), so the portal no
longer makes all admins share nginx's limit; and a direct request claiming another address in
`X-Forwarded-For` still counted against the real one (→ 7). If the network is ever recreated, re-read
its subnet and update `TRUST_PROXY` — a stale value fails safe (nothing trusted).

The 2026-10-19 run shipped the R1 scope change: the image now carries ffmpeg, and 7 migrations ran
over the tunnel. `/` dropped to 2.2 GB free while both images existed and returned to 3.1 GB once the
old one was removed — keep doing that removal. To prove video works on the host, the pipeline can be
run inside the worker on a synthetic clip (`docker exec jamii-uat-worker` → `ffmpeg -f lavfi -i testsrc`
→ `processVideo`), in `/tmp`, without touching data.

Both halves were redeployed on 2026-10-16: the portal for its design pass, and the API because the
60-minute admin idle timeout is enforced server-side — shipping only the portal would have had it
warn at 55 minutes while the server still cut the session at 30.

Two things the second run showed, worth keeping:

- **Remove the superseded image.** `docker load` moves the `jamii-air-api:uat` tag and leaves the
  old image untagged, ~580 MB a time, on a root filesystem with about 3 GB free. The deploy now
  captures the old id first and removes it after the containers are up. That is our own image, not
  another project's, so it is inside what the owner asked for.
- **Clear stale portal assets.** Vite's filenames are content-hashed, so an upload adds files
  rather than replacing them. Delete the files that are **not in the new `admin/dist/assets`** — not
  "what `index.html` does not reference": lazily loaded chunks (the dashboard's `TrendChart`) are
  named only inside the main script.

After a redeploy, check the running API rather than the repository:

```bash
curl -s http://41.59.227.223:4011/api/v1/openapi.json | grep -o "extends the [0-9]*-minute idle timeout"
```

It answers from the image that is actually running, so it catches a build that did not ship.

## Still open

- **No IP allowlist** on the portal or `/api/v1/admin/*` (spec'd in task 4.7); it waits for the
  office IPs in Plan 5.0. Mandatory 2FA is the only gate meanwhile.
- **Self-signed TLS** on the portal, and the API and media are **plain HTTP** — fine for the
  `preview` APK (`usesCleartextTraffic` is on for every non-production variant) but replace both
  with real certificates once the domain exists (Plan 5.0).
- **No real email provider**: Mailpit catches password-reset mail. Read codes at `127.0.0.1:8026`
  through a tunnel. **Testers cannot reset their own passwords**; a super-admin sets a new one for
  them in the portal (I.11, since 2026-12-01). Production refuses that setting, so a real email
  provider is needed before then; a free tier (Resend, Brevo) covers a ten-user pilot many times
  over.
- **Share links** are `http://41.59.227.223:4011/p/…`, so Android App Links cannot verify
  (that needs the https domain, task 3.9.f). `jamiiair://` deep links still work.
- **No backups** of `/home/jamii-air/data` (Plan 5.2) and no Sentry/PostHog (Plan 5.0).
- `/` on the host is at 97–99% (756 MB free on 2026-11-09, 561 MB before the 2026-11-18 run and 1.7 GB after it: the other projects' use moves both ways). Watch it: if it fills, it takes the other four projects down with us.
