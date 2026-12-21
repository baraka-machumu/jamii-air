# Jamii Air — Implementation Plan

| | |
|---|---|
| **Document** | 06 — Implementation Plan |
| **Version** | 1.83 (2026-12-21: `main` pushed after 81 local commits; CI's first run since 2026-11-01 fixed: `cross-spawn` 7.1.2 in the API and the app (critical audit, GHSA-ghv9-86vm-4v8m), and the counter recount's deadlock with likes and comments (Schema §35, migration `k_reconcile_no_key_lock`, not yet on UAT)) · 1.82 (2026-12-03: K6 P8 on UAT, EAS Update 33e7584c) · 1.81 (2026-12-02: K6 P8 receipts, the seller's Sales summary and Transactions — built through database, API and app, Review, not on UAT) · 1.80 (2026-12-01: I.11 a super-admin sets passwords, built and on UAT) · 1.79 (2026-11-24: K6 on UAT with the fake payment provider — migrations, delta image, portal, EAS Update 65324e02; device checks next) · 1.78 (2026-11-24: K6 portal Orders and Payments built (tracker P4), not on UAT) · 1.77 (2026-11-23: K6 cart, payments and delivery — the rows below brought up to D-23 / D-24; database (P1), API (P2) and app (P3) built against the fake provider, not on UAT; tracker [k6-payments-delivery.md](backlog/k6-payments-delivery.md)) · 1.76 (2026-11-20: I.10 on UAT — portal bundle) · 1.75 (2026-11-20: I.10 the portal's page white and a sign-in page with a picture — Review, not on UAT) · 1.74 (2026-11-20: I.8 and I.9 on UAT — dist delta, portal, `ADMIN_TOTP_REQUIRED=false` on the host) · 1.73 (2026-11-20: I.9 admin 2FA can be switched off on local and UAT for now — Review) · 1.72 (2026-11-20: I.8 the portal in the Kidili look, and lists that show their data — Review, not on UAT) · 1.71 (2026-11-19: I.7 chat photo with a caption, never filling the chat — API delta on UAT and EAS Update fae348db) · 1.70 (2026-11-18: K6b and K6a.2 on UAT — migrations, delta image, `LIPA_MERCHANT_SHOP_AUTH` on the host, portal, EAS Update 8e91093f; device checks K6.a, K6.b next) · 1.69 (2026-11-18: K6a.2 Apply to sell signs in to the applicant's Lipa merchant account first — built through every layer, Review) · 1.68 (2026-11-18: K6b catalogue — the portal built; K6b built through every layer, Review) · 1.67 (2026-11-18: K6b catalogue — the app built, Review) · 1.66 (2026-11-18: K6b catalogue — database and API built, Review) · 1.65 (2026-11-09: I.2 on UAT, over EAS Update `cfd234a7`, and in a new `preview` APK) · 1.64 (2026-11-09: I.2 icons instead of emoji and typed symbols in the app and portal) · 1.63 (2026-11-05: stage H on the phone over EAS Update `3e707594`) · 1.62 (2026-11-05: stage H, a human touch on Baraza — Design Brief §16.14) · 1.61 (2026-11-04: K6a on UAT and over EAS Update `015e46fe`) · 1.60 (2026-11-04: K6a Seller applications in the portal — K6a built through every layer) · 1.59 (2026-11-04: K6a Apply to sell and My shop in the app) · 1.58 (2026-11-04: K4 Udaku deployed to UAT and shipped over EAS Update `e1c1ce6e`, with K6a's server half) · 1.57 (2026-11-04: K6a sellers over HTTP) · 1.56 (2026-11-04: K6 Shops started — K6a sellers in the database) · 1.55 (2026-11-04: K4.5 Udaku rooms in the portal — K4 built through every layer) · 1.54 (2026-11-04: K4.4 Udaku rooms in the app) · 1.53 (2026-11-04: K4.3 Udaku rooms over HTTP) · 1.52 (2026-11-04: K4 Udaku and K6 Shops started at the owner's request — K4.1 drawing skipped, K4.2 in the database) · 1.51 (2026-11-04: Stories and Chat deployed to UAT and shipped over EAS Update `fcad203f`) · 1.50 (2026-11-04: K5.5 reported messages in the portal) · 1.49 (2026-11-04: K5.4 Chat in the app; story replies) · 1.48 (2026-11-04: K5.1 live gateway and K5.3 chat API) · 1.47 (2026-11-04: K5 Chat started at the owner's request, ahead of K4 — K5.2 in the database) · 1.46 (2026-11-03: K3.5 reported stories in the portal) · 1.45 (2026-11-03: K3.4 Stories in the app) · 1.44 (2026-11-03: K3.3 Stories over HTTP) · 1.43 (2026-11-03: K3 Stories started at the owner's request — K3.2 in the database) · 1.42 (2026-11-03: K2.7 the Ocean's comment input stays above the keyboard) · 1.41 (2026-11-04: I.1 enlarge a photo on the post) · 1.40 (2026-11-03: stage B — the Baraza redesign, approved and built) · 1.39 (2026-11-03: K2.6 fixes from the first Ocean run on UAT) · 1.38 (2026-11-03: K2 deployed to UAT and shipped over EAS Update at the owner's request) · 1.37 (2026-11-03: K2.3b comments as a sheet over the Ocean built) · 1.36 (2026-11-03: K2.5 views on the portal's post detail built; K2 deploy waits for K1 Done) · 1.35 (2026-11-01: K2.3 The Ocean in the app built) · 1.34 (2026-11-01: K2.2 `GET /ocean` and `POST /posts/:id/view` built) · 1.33 (2026-11-01: K2.1 The Ocean in the database built, ahead of K1's device checks) · 1.32 (2026-11-01: K1.7 — UAT deployed, `preview` APK built; device checks left) · 1.31 (2026-11-01: K1.5 Saved posts built) · 1.30 (2026-11-01: K1.6 Kidili in pushes, emails, share page and portal built) · 1.29 (2026-11-01: K1.4 restyle and New post on one screen built) · 1.28 (2026-11-01: K1.3 Kidili navigation built) · 1.27 (2026-11-01: K1.2 Kidili name, icons and splash built) · 1.26 (2026-11-01: K1 started — K1.1 Kidili tokens built) · 1.25 (2026-11-01: K.0.b done — canvas approved, open questions answered, D-22 no commission for now; K1 next) · 1.24 (2026-10-31: the app becomes **Kidili** — increment K in six prioritised stages, §1.0b and §4 "Increment K"; K.0 docs done) · 1.23 (2026-10-27: production on hold; private accounts and Google sign-in added as increment A — §1.0a, §4) · 1.22 (R1 scope change: a video froze after the screen turned off — S.8) · 1.21 (Plan 5.4 security review done: [09](09-security-review.md)) · 1.20 (R1 scope change: two defects from the first device run — videos would not play, carousel swipes were slow — S.7) · 1.19 (R1 scope change 2026-10-16: video posts, carousels, replies, hashtags and the shared-post defect, built through every layer — §4 "R1 scope change") · 1.18 (Phase 3: 3.1–3.8 built and checked on the reference Android; 3.9 engagement, 3.10 notifications and 3.11 safety built) |
| **Status** | **Approved** — 2026-10-11 |
| **Date** | 2026-10-10 |
| **Team** | 1 engineer building with Claude Code; Product (stakeholder) as product owner |
| **Related** | All documents 00–05 |

---

## 1. Summary

The work is done **one layer at a time**, bottom-up, and **each layer is built in small agile iterations** (§2). Every iteration delivers a working, tested, demonstrable increment, and the backlog is re-prioritised after each one. A layer is finished when its exit gate passes, so every layer is built on top of something that already works.

| Phase | Layer | Folder | Outcome |
|---|---|---|---|
| **0** | **Docs** | `docs/` | Documents approved, open questions answered, accounts and legal texts ready |
| **1** | **Database design** | `backend/prisma/` | Complete schema and every stored procedure, with integration tests, on PostgreSQL 18 |
| **2** | **Backend** | `backend/` | Full REST API (`/api/v1`, `/api/v1/admin`), media and push workers, running on UAT |
| **3** | **Mobile** | `mobile/` | Complete app against the UAT API, tested on Android (iOS verified in Phase 5) |
| **4** | **Admin portal** | `admin/` | Moderation web app against the UAT admin API |
| 5 | Release readiness | all | Production, backups, load test, security review, store listings |
| 6 | Private pilot | — | 10 users complete the core loop; go/no-go for R1.1 and R2 (Reels) |

**No time estimates.** Iterations are goal-based, not time-boxed: an iteration ends when its goal is met (demoed and accepted), and a phase ends when its **Exit** gate passes. The next one starts immediately.

```mermaid
flowchart LR
    P0[0 Docs] --> P1[1 Database design]
    P1 --> P2[2 Backend]
    P2 --> P3[3 Mobile]
    P3 --> P4[4 Admin portal]
    P4 --> P5[5 Release readiness]
    P5 --> P6[6 Private pilot]
    D1[Visual design: brand, tokens, mobile screens] -.needed by.-> P3
    D2[Visual design: admin wireframes] -.needed by.-> P4
```

Visual design (Design Brief, doc 04) is produced by the engineer with Claude Code: the mobile designs as the first increment of Phase 3, the admin wireframes as the first increment of Phase 4.

**Status (2026-11-04):**

| Phase | State | Tracker |
|---|---|---|
| 0 Docs | ✅ Complete | §4 Phase 0 |
| 1 Database design | ✅ **Done** (2026-10-16): built and tested, CI green, commits reviewed | [Phase 1 backlog](backlog/phase-1-database-E0-E1.md#status) |
| 2 Backend | ✅ **Done** (2026-10-16): built and tested, running on UAT since 2026-10-15, exit gate met, CI green, commits reviewed | [Phase 2 backlog](backlog/phase-2-backend.md#status) |
| 3 Mobile | ✅ **Done.** Built end to end and running against UAT. Designs approved; 3.1–3.12 all built. 3.1–3.11 were checked on the reference Android on the dev build (2026-10-14). On 2026-10-16 the owner installed the **`preview` APK against the UAT API** and completed the core loop on their own Android — registration with an invite code, posting, likes and notifications — which is the `preview` demo Phase 3's exit asked for. Two faults came out of that session and were fixed and shipped over EAS Update: the keyboard covering form fields, and the near-invisible Profile tab. Mobile CI is green. **✅ Done (2026-10-16)**: the commits are reviewed. Still open on the device, none of it part of the phase gate: 3.12.a (Maestro has never been run, needs `adb`), 3.12.c (accessibility at maximum font with TalkBack), 3.12.d (the Update required screen), and 3.9.f (https share links, which waits for the domain) | [Phase 3 backlog](backlog/phase-3-mobile.md#status) |
| 4 Admin portal | ✅ **Done, bar 4.7 hosting.** 4.1–4.6 and 4.8 built: Vite + React + TS, Tailwind 4 + shadcn/ui, sign-in with mandatory 2FA, dashboard, reports queue and detail, users, invites, audit log, admins, and a Playwright run of the exit path. 4.7 (hosting) is **part done** — the portal is served on UAT with self-signed TLS; the IP allowlist and real certificates wait for Plan 5.0. Given a design pass on 2026-10-16: a grouped icon sidebar, a top bar with an account menu, one page-header shape, dark mode, and a recharts headline chart beside the twelve tiles. Sessions now idle out after 60 minutes, not 30. **Admin and Admin E2E are both green on GitHub**, so the Playwright exit path runs in CI (4.8.j). **✅ Done (2026-10-16)** bar 4.7 hosting: the commits are reviewed. Still worth doing: one session looking at the portal by hand (4.2.h, 4.3.f, 4.6.l) | [Phase 4 backlog](backlog/phase-4-admin.md#status) |
| **R1 scope change** | **Review** (2026-10-18): video posts, multi-photo carousels, comment replies and hashtags moved into R1 by the owner on 2026-10-16 (BRS §6.1), plus the fix for a shared post not appearing. Built through every layer and committed; every suite green locally. The `preview` build with `expo-video` (2026-10-19) and the UAT deploy with ffmpeg are done; the first device run found three defects (videos would not play, slow carousel swipes, several videos at once), fixed and shipped over EAS Update on 2026-10-20 (S.7) and confirmed on the phone. A video frozen after the screen turned off (found on UAT 2026-10-27) is fixed as S.8. **Open:** the device checks S.5 | [R1 scope change backlog](backlog/r1-scope-change.md#status) |
| **Increment A** — private accounts, Google sign-in | **In progress** (2026-10-27): private accounts (epic P) built through every layer, deployed to UAT and shipped to the APK over EAS Update — device checks next. Google sign-in (epic G) waits for the owner's Google Cloud OAuth client (A.5) | [Increment A backlog](backlog/r1-accounts-privacy.md#status) |
| **Increment K — Kidili** | **In progress.** The app becomes Kidili (BRS §6.3): new name and navigation, The Ocean, Stories, Udaku rooms, one-to-one Chat, Shops; [design canvas](https://claude.ai/artifact/9X3qXrP46Z5piDjwbFzr9p) approved 2026-10-31, open questions answered 2026-11-01. **Built (Review), 2026-11-04:** K1 brand & navigation, K2 The Ocean, **B** the Baraza redesign, I.1 photo zoom, **K3 Stories** (database → API → app → portal) and **K5 Chat** with its live Socket.IO gateway (database → API → app → portal) — K3 and K5 at the owner's request of 2026-11-03, ahead of K2's device checks and before K4. **On UAT and the phone (2026-11-04, EAS Update `fcad203f`):** all of the above. **K4 Udaku rooms and K6 Shops started 2026-11-04** at the owner's request ("start udaku rooms and shops"): K4.1 drawing skipped as K3.1 was; **K4 built through every layer (K4.2–K4.5, Review)**: database, API, app and portal. **K6a sellers built through every layer (Review)**: database, API, app and portal. **K4 on UAT and the phone (2026-11-04, EAS Update `e1c1ce6e`)**, with K6a's database and API. **K6a on UAT and the phone (2026-11-04, EAS Update `015e46fe`).** **K6a.2 (2026-11-18, the owner's request): Apply to sell signs in to the applicant's Lipa merchant account first — built through every layer (Review), not on UAT yet.** **K6c cart and orders, K6d payments through the Jamii gateway (D-24) and K6f delivery tracking: database, API, app and portal built 2026-11-20 / 24 and on UAT with the fake provider 2026-11-24 (EAS Update 65324e02).** **Left:** device checks K4, K6.a and K6.c–K6.k; live location (P5), the real gateway once Kidili's credentials arrive; device checks for K1–K5, B and I | [Increment K backlog](backlog/kidili.md#status) |
| 5–6 Release, pilot | **On hold** (owner, 2026-10-27, D-13) — 5.4 done | §4 Phases 5–6 |

- **Counts now (2026-11-04):** database 31 migrations, 171 functions, drift check clean, 224 procedure tests; backend 120 API paths, 77 unit and 119 e2e tests (including real Socket.IO clients); mobile 376 jest tests, lint and types clean; admin portal 111 unit tests (one `Dashboard.test.tsx` test times out now and then in a full local run and passes alone). The bullets below are the Phase 1–4 record.
- **Database:** 11 migrations and 94 functions. The drift check passes, and the 123 procedure tests pass, including the authorization matrix and the SR-01/03/04 security checks. Every measured P95 is under 50 ms at 10k users / 1M posts (task 1.13).
- **Backend:** 56 API paths, all in the OpenAPI spec. 48 unit and 77 e2e tests pass, including a spec-driven authorization sweep and the upload-security tests. Every endpoint has an e2e call. The API was reviewed against every App Flow screen ([07-api-review.md](07-api-review.md)).
- **Mobile:** 210 jest tests pass (screens against a stubbed API, plus optional live tests against the local API); typecheck, lint and `expo-doctor` (21/21) clean. Mobile CI green at `59e4527`. The `preview` APK built on 2026-10-15 ([build 91a5c533](https://expo.dev/accounts/bmachumu/projects/jamii-air/builds/91a5c533-5b0f-4f63-b7c3-a854cadffb0e)) points at the UAT API and is installed on the owner's Android. JavaScript-only fixes reach it over **EAS Update** without a rebuild, which is how the two faults found on 2026-10-16 shipped.
- **Admin portal:** 101 unit tests and a 7-step Playwright run of the exit path, both green in CI. First load is 170 kB gzipped; the chart is a separate 109 kB chunk fetched only on the dashboard.
- **✅ Phases 1–4 are Done (2026-10-16).** `main` pushed, all four workflows green on GitHub
  (Database, Backend, Mobile, Admin, plus the Admin E2E job that drives the portal in a real
  browser), and the commits reviewed by the owner. The work was reviewed **as commits on `main`
  rather than through a pull request** — a single-engineer repo never branched — so the Definition
  of Done's "reviewed PR" was met in substance, not in form. Worth knowing when reading the
  history back.
- **Still open, and not part of the phase gate:**
  - make the **Database**, **Backend**, **Mobile** and **Admin** checks required in `main`'s branch protection;
  - create the GitHub board (§9; the `gh` CLI is installed now).
- **UAT is live (2026-10-15):** the API (`http://41.59.227.223:4011`), the admin portal (`https://41.59.227.223:4012`, self-signed TLS) and media (`http://41.59.227.223:4013`) run on the shared UAT host, so remote testers can use a `preview` APK. Deployed and verified end to end from outside; see [deploy/uat/README.md](../deploy/uat/README.md). **Still deferred:** Sentry and metrics (task 2.16), the portal IP allowlist (4.7) and real TLS, all of which need Plan 5.0.
- **Repository:** [`baraka-machumu/jamii-air`](https://github.com/baraka-machumu/jamii-air) on GitHub. `backend/` holds the API, worker and database; `mobile/` holds the Expo app; `admin/` holds the moderation portal; `deploy/uat/` holds the UAT stack and its runbook.

### 1.0 Scope change (2026-10-16 → built 2026-10-18)

After the core loop was shown on a real phone, the owner moved **video posts** (from R2),
**multi-photo carousels** (from R1.1), **replies to comments** and **hashtags** (from R3) into
Release 1, and raised one defect: a post did not show up properly once shared. BRS §6.1 records
what moved and what it costs. It is built as one increment across all layers (§4 "R1 scope
change"), tracked in [backlog/r1-scope-change.md](backlog/r1-scope-change.md).

This lands **before** the pilot decision below and does not change it — but it adds two steps in
front of any pilot: a new `preview` build, and a UAT deploy of the image that now carries ffmpeg.

### 1.0a Production on hold; private accounts and Google sign-in (2026-10-27)

The owner decided to **keep building on UAT and leave production aside** until they say otherwise
(D-13). That settles the fork in §1.1 for now: Phase 5's paid steps (5.0 servers, domain, store
accounts; 5.1–5.3) wait, and new work is product.

Two features came in the same day (BRS §6.2): **private accounts** with follow requests, and
**sign in with Google**, which needs no invite code (D-13). They are built as increment **A**
in the usual layer order (§4 "Increment A"), private accounts first because they need nothing
from outside; Google sign-in needs a free Google Cloud OAuth client, which the owner creates.
Tracker: [backlog/r1-accounts-privacy.md](backlog/r1-accounts-privacy.md).

### 1.0b Jamii Air becomes Kidili (2026-10-31)

The owner brought a new user design and reshaped the app around it: it is renamed **Kidili** and
gains **The Ocean** (vertical videos), **Stories**, **Udaku rooms**, one-to-one **Chat** and
**Shops**, with a new navigation (BRS §6.3, decisions D-14…D-21). Before any code, every main
screen was drawn on a [design canvas](https://claude.ai/artifact/9X3qXrP46Z5piDjwbFzr9p) (Design
Brief §15), and the owner answered the open questions there.

It is built as increment **K** (§4 "Increment K"): **six stages in priority order**, each going
through the usual layers (docs → database → backend → mobile → admin) and each shippable to UAT on
its own. Increment A carries on beside it: its device checks (A.8) and Google sign-in (waiting on
A.5) are not blocked by K. Production stays on hold (D-13).

Tracker: [backlog/kidili.md](backlog/kidili.md).

### 1.1 Where the project stands (2026-10-16)

The core loop works on a real phone against a real server: the owner installed the `preview` APK,
registered with an invite code, posted, liked and received notifications. Everything through the
admin portal is built, every check is green on GitHub, and all of it is deployed to UAT.

**The next decision is not a task, it is a fork.** The pilot (Phase 6) needs ten real users, and
they can either be invited onto **UAT now** or wait for **production** (Phase 5). The plan's layer
order says production first; what the UAT deploy showed is that the pilot does not technically
need it. What it does need is weighed below.

| If the pilot runs on UAT | Cost |
|---|---|
| **Password reset does not work** | No transactional email provider, so reset codes land in Mailpit, which only the engineer can read over a tunnel. There is no admin-side reset either. **A tester who forgets their password is locked out for good.** This is the one hard blocker, and a free tier (Resend, Brevo) clears it well inside ten users. |
| Plain HTTP for the API and media | Passwords and photos travel in the clear. Acceptable for a short shakedown among people who know; not acceptable for a pilot that is meant to produce evidence. |
| No backups | Losing the host loses the pilot's evidence, which is the point of running it (BO-1). |
| No crash reporting | A crash on someone's phone leaves no trace, so a bad build is only found by asking. |

Every non-code item below — accounts, costs, the checks that need a person, the decisions — is
tracked in one place: **[08 Release Readiness Tracker](08-release-readiness-tracker.md)**.

**Recommended order:** add a free-tier email provider, run a two-or-three person shakedown on UAT
to find what only real use finds, then decide whether the pilot proper justifies Phase 5's costs
(servers, domain, Apple Developer, Play Console). Nothing in that order wastes work: 5.0 is needed
either way, and a shakedown de-risks it.

## 2. Agile delivery model

### 2.1 How the layer order and agile fit together

The **layer order is the outer loop** (Phase 0 → 6). **Inside each layer, work is agile**: the layer's tasks are split into increments by **epic**, built one increment at a time, each one deployed to UAT and demoed before the next starts.

```mermaid
flowchart LR
    B[Backlog: user stories from BRS] --> R[Refine and pick next increment]
    R --> P[Iteration planning: goal + stories]
    P --> D[Build + test, daily sync]
    D --> V[Review / demo on UAT]
    V --> T[Retrospective]
    T --> B
    V -.feedback and gaps.-> B
```

Feedback flows **backwards** freely: if the mobile layer finds a missing field or endpoint, a story is added to the backlog and fixed in the database/backend layer straight away (migration + procedure + tests + API), without waiting for a new phase.

### 2.2 Epics and increments

Epics come from the BRS (doc 01 §8). Each layer delivers the epics **in the same order**, so each increment is a slice of that layer that can be demoed on its own.

| # | Epic (BRS) | Phase 1 — Database | Phase 2 — Backend | Phase 3 — Mobile | Phase 4 — Admin portal |
|---|---|---|---|---|---|
| E0 | Foundation | 1.1–1.3, 1.14 | 2.1–2.4, 2.16 | 3.1–3.3 | 4.1, 4.7 |
| E1 | Accounts & access (BR-AC) | 1.4 | 2.5 | 3.4 | 4.2 |
| E2 | Profiles & social graph (BR-PR) | 1.5 | 2.6 | 3.5–3.6 | — |
| E3 | Content (BR-CT) | 1.6 | 2.7–2.8 | 3.7 | — |
| E4 | Feed & engagement (BR-FD) | 1.7–1.8, 1.13 | 2.8–2.9 | 3.8–3.9 | — |
| E5 | Notifications (BR-NT) | 1.9 | 2.10 | 3.10 | — |
| E6 | Safety & moderation (BR-SF) | 1.10 | 2.11–2.12 | 3.11 | 4.4–4.6 |
| E7 | Data & insight (BR-DI) | 1.11 | 2.13 | 3.12 | 4.3 |
| E8 | Quality & hardening | 1.12 | 2.14–2.15 | 3.12 | 4.8 |

**One iteration = one increment** (one cell of the table), or a smaller slice of it if the increment is large. Phase 0 (docs) and Phase 5 (release readiness) each run as one iteration.

### 2.3 Backlog

| Item | Agreement |
|---|---|
| Tool | GitHub Projects board **Jamii Air** linked to the repo; stories are drafted in [`docs/backlog/`](backlog/) and turned into issues with `create-github-issues.mjs`: **Backlog → Ready → In progress → Review → Done**. |
| Stories | Written as *"As a ⟨persona⟩, I want ⟨goal⟩ so that ⟨benefit⟩"*, linked to a BRS ID (e.g. BR-AC-01) and an epic; labels `db`, `api`, `mobile`, `admin`. Technical work (e.g. the drift check) is written as a team story. |
| Priority | MoSCoW from the BRS (M / S / C). **Must** stories first; Should and Could stories are pulled in only after the Musts of that increment are Done. The scope-cut order (§8) is the bottom of the backlog. |
| Refinement | Before each iteration: split the next increment into stories, add acceptance criteria, check the Definition of Ready. |
| WIP limit | At most 2 stories **In progress** at once: finish before starting. |

**Definition of Ready (a story can enter an iteration when):** it has a BRS ID or a stated technical reason; acceptance criteria are written (Given / When / Then); the procedure, endpoint or screen it touches is named; the lower-layer stories it depends on are Done; for UI stories, the design is available.

### 2.4 Ceremonies (goal-based, no fixed lengths)

| Ceremony | When | Output |
|---|---|---|
| Iteration planning | Start of each increment | Iteration goal (one sentence) + selected stories |
| Daily check-in | Each working day | Engineer updates the board: done / next / blockers; blockers raised with the product owner |
| Review / demo | When the iteration goal is met | Demo on UAT (Swagger or test scripts for database and backend; reference Android for mobile; browser for admin). Product owner accepts or adds stories. |
| Retrospective | After each review | 1–3 concrete improvements, added to the backlog |
| Phase gate | When all increments of a layer are Done | Exit criteria checked; move to the next layer |

### 2.5 Roles

| Role | Who | Responsibilities |
|---|---|---|
| Product owner | Product | Orders the backlog; writes and accepts stories; accepts each review |
| Engineer | 1 engineer | Splits stories small; builds, tests, demos; runs planning, review and retro; keeps the board current; reviews and merges everything |
| AI pair | Claude Code | Drafts code, migrations, procedures, tests, designs and docs per story; runs code reviews (`/code-review`) on every PR |

### 2.6 Progress tracking (no time estimates)

Progress is tracked by **flow**, not deadlines: stories Done per iteration, cycle time per story (In progress → Done), open bugs, and the **epic burn-up** (Must stories Done ÷ total, per layer). These are discussed at the retrospective and never used as targets.

## 3. Ways of working

| Topic | Agreement |
|---|---|
| Repository | One Git repository, `jamii-air`, with sibling apps `backend/`, `mobile/`, `admin/` and `docs/`. The apps share no code; `mobile/` and `admin/` talk to `backend/` only over HTTP and generate their API types from the backend's OpenAPI spec. |
| Branching | `main` always deployable. Short-lived branches `feat/<layer>-<topic>` (e.g. `feat/db-auth`, `feat/mobile-feed`), PR with CI green and a Claude Code review (`/code-review`) before the engineer merges; squash merge. |
| Commits | Conventional Commits, scoped by app: `feat(db): …`, `feat(api): …`, `feat(mobile): …`, `feat(admin): …`. |
| CI gate | lint · typecheck · unit · **stored-procedure integration tests** · **SP drift check** · API e2e · build (backend, mobile typecheck, admin build). Each app's jobs run only when its folder changes. |
| Database changes | Every table or procedure change = a migration + updated file under `backend/prisma/functions/` + integration tests, in the same PR (TRD §6.3). Signature changes follow expand → contract. |
| Deploys | Merge to `main` → UAT (API, worker, admin portal). Production = manual approval. Mobile: EAS `preview` build at the end of each mobile milestone. |
| Tracking | One GitHub issue per story; labels by layer (`db`, `api`, `mobile`, `admin`) and epic (`E0`…`E8`); milestone per phase; board as in §2.3. |
| Docs | API or schema changes update TRD / Schema doc in the same PR. ADRs in `docs/adr/`. |

### Definition of Done (every task)

1. Code merged with review; CI green.
2. Every new or changed stored procedure has integration tests: happy path, each error code it raises, and authorization cases (owner / other user / blocked / suspended / admin role).
3. API changes reflected in OpenAPI; mobile and admin types regenerated.
4. Mobile: loading, empty, error and offline states; strings in `en` and `sw`.
5. No secrets, tokens, passwords or dates of birth in logs.
6. Works on the reference Android device (mobile) / latest Chrome & Edge (admin).

## 4. Phase-by-phase plan

### Phase 0 — Docs

| # | Task | Owner |
|---|---|---|
| 0.1 | ✅ BRS signed off (2026-10-10); ✅ open questions answered (D-7…D-12, [00 §3a](00-README.md)); ✅ docs 00, 02–06 approved (2026-10-11) | Product + Engineer |
| 0.2 | ✅ GitHub account (barakabryson@gmail.com); ✅ repo [`baraka-machumu/jamii-air`](https://github.com/baraka-machumu/jamii-air); Container Registry when 2.16 needs it. Other accounts are **not needed now** — see 5.0 | Engineer |
| 0.3 | ✅ App identifiers: Android package and iOS bundle ID **`tz.jamiiair.app`**, URL scheme `jamiiair`. Domain and DNS move to 5.0 — UAT is reached by IP | Product |
| 0.4 | Terms of Service (incl. **18+ requirement**), Privacy Policy, Community Guidelines — legal review | Product |
| 0.5 | Product reviews doc 04 (Design Brief); designs are produced by the engineer with Claude Code in Phases 3–4 | Product |
| 0.6 | Reference device: 1 mid-range Android (testing is **Android-only** for now; an iPhone is added in 5.0) | Engineer |
| 0.7 | ✅ Local development environment ready (Docker 29 + Compose v5, Node 24, Git). UAT server access: address provided through the environment variable `UAT_SERVER_IP`; confirm SSH key access before the first UAT deploy (2.16). Production servers move to 5.0 | Engineer |

**Exit:** ✅ docs approved; ✅ GitHub repo exists; ✅ local Docker works. **Phase 0 complete (2026-10-11).**

### Phase 1 — Database design

The whole data layer from the Schema document (doc 05): every table, constraint, index and stored procedure, tested directly in PostgreSQL before any API code uses it. Lives in `backend/prisma/`.

| # | Task |
|---|---|
| 1.1 | ✅ `docker-compose.yml` at `backend/`: **PostgreSQL 18**, Redis 7, MinIO (+ bucket init), Mailpit; init script creating roles `jamii_owner`, `jamii_app` |
| 1.2 | ✅ Prisma setup (ESM client, TypedSQL enabled); migration `init` (extensions, enums, `fn__touch_updated_at`, helper functions, grants script) |
| 1.3 | ✅ **Stored-procedure framework:** ✅ `prisma/functions/` layout; ✅ `npm run db:fn-migration` script; ✅ **drift check** (fresh DB → compare `pg_get_functiondef` with source files); Testcontainers harness that calls functions as `jamii_app`; security checks from TRD §13.1 (SR-01 direct-write test, SR-03 `search_path` check, SR-04 `EXECUTE` grep); sample `fn_ping(p_viewer_id)` raising `JA404` |
| 1.4 | ✅ Migration `users_auth`: users (DOB + **18+ CHECK**), invite_codes, refresh_tokens, password_reset_codes, device_push_tokens. Procedures: `fn_register_user` (age ≥ 18, invite, first session), `fn_get_login_candidate`, `fn_create_session`, `fn_rotate_refresh_token` (reuse detection), `fn_revoke_session`, `fn_update_profile`, `fn_get_profile`, `fn_create_password_reset` (S), `fn_reset_password` (S) |
| 1.5 | ✅ Migration `social_graph_search`: follows, blocks, trigram indexes. Procedures: `fn_follow_user`, `fn_unfollow_user`, `fn_get_followers`, `fn_get_following`, `fn_search_users` |
| 1.6 | ✅ Migration `media_posts`: media_assets, media_variants, posts, post_media, idempotency_keys, pending_object_deletions. Procedures: `fn_create_upload_intent`, `fn_create_post` (ownership, idempotency), `fn_complete_media_processing`, `fn_fail_media_processing`, `fn_get_post`, `fn_delete_post`, `fn_update_post_caption` (C) |
| 1.7 | ✅ Feed procedures `fn_get_home_feed`, `fn_get_profile_posts` + index tuning |
| 1.8 | ✅ Migration `engagement`: likes, comments. Procedures: `fn_like_post`, `fn_unlike_post`, `fn_add_comment`, `fn_delete_comment`, `fn_get_post_comments` |
| 1.9 | ✅ Migration `notifications`; notification inserts in like/comment/follow procedures (dedupe, no self); procedures `fn_get_notifications`, `fn_get_unread_count`, `fn_mark_notifications_read`, device-token functions, `fn_get_push_payload`, `fn_mark_notification_pushed` |
| 1.10 | ✅ Migration `moderation_admin`: reports, moderation_actions, admin_users, admin_sessions, admin_audit_log. Procedures: `fn_block_user`, `fn_unblock_user`, `fn_get_blocked_users` (+ block filtering in **every** read procedure), `fn_submit_report`, `fn_request_account_deletion`, all `fn_admin_*` (auth, dashboard, reports, users, content, invites, audit, admins) |
| 1.11 | ✅ Migration `metrics_maintenance`: daily_metrics; all `fn_maint_*` (upload-intent cleanup, stuck-media requeue, object-deletion claim/complete, idempotency purge, content/account purges, counter reconciliation, daily metrics); final grants |
| 1.12 | ✅ Procedure test suite: under-18 rejected by the CHECK; duplicate username in any letter case; refresh-token reuse revokes the family; follow/like counters correct under parallel calls; blocked users invisible in every read; authorization matrix per procedure |
| 1.13 | ✅ Seed 10k users / 1M posts in a scratch DB; measure with `auto_explain` (plans inside functions). `npm run db:perf`; results: 10k users, 1M posts, 1.47M follows, 3M likes, 300 viewers, as jamii_app, local Docker. P95: feed 27 ms (page 2: 17), grid 6, comments 3, notifications 8, unread 4, profile 3, search 8. The Schema v1.1 feed query measured 124 ms; it was replaced by a per-author top-N (Schema §16) |
| 1.14 | ✅ GitHub Actions CI for the database: migrations on a fresh PG 18, procedure tests, drift check (`.github/workflows/db.yml`; branch protection still to be set on GitHub) |

**Exit:** all migrations apply cleanly to a fresh PostgreSQL 18; every procedure in Schema doc §8 exists and passes its tests; the drift check fails when a function file is edited without a migration; `jamii_app` has **no** table write privileges; feed procedure P95 < 50 ms on 1M posts.

### Phase 2 — Backend

NestJS API and workers on top of the finished procedures. The API layer validates input, authenticates, calls procedures and shapes responses; business rules stay in the database.

| # | Task |
|---|---|
| 2.1 | ✅ Backend clean-up: package renamed to `jamii-air-api`; `@nestjs/observe` removed; demo `UserController` deleted |
| 2.2 | ✅ Typed config module with env validation (separate `DATABASE_URL` for the app role and `MIGRATION_DATABASE_URL` for the owner role) |
| 2.3 | ✅ `PrismaService` + TypedSQL call wrappers; common layer: `ValidationPipe`, exception filter with **`JA<status>` SQLSTATE → API error mapping**, request-ID, `nestjs-pino` with redaction, `helmet`, `/api/v1` prefix, health endpoints, Swagger (non-prod) |
| 2.4 | ✅ Cursor codec (encode/decode, sentinel) + tests |
| 2.5 | ✅ Auth module: Argon2id hashing, JWT, token hashing, guards, `@CurrentUser()`, rate limits; password reset email via Mailpit/provider |
| 2.6 | ✅ Users module: profile, edit profile, follow/unfollow, followers/following, search |
| 2.7 | ✅ Media (local: MinIO serves variant keys publicly as the stand-in for the nginx media cache, which comes with the server setup; HEIC is converted on the phone because prebuilt sharp has no HEVC decoder): `StorageService` (presigned PUT with signed type/length, HEAD, delete) for MinIO; **Redis + BullMQ**; throttler → Redis storage; media worker (sharp): decode-validate, auto-orient, **strip EXIF/GPS**, variants, blurhash, retries; nginx media cache for variant paths only + `mediaUrl()` helper |
| 2.8 | ✅ Posts and feed modules (create with `Idempotency-Key`, get, delete, caption edit, home feed, profile grid; media URLs, `nextCursor`) |
| 2.9 | ✅ Engagement: likes, comments; `shareUrl`; landing page for `/p/*`, `/u/*`; `assetlinks.json`, `apple-app-site-association` (identities from env: empty until 0.3 app identifiers exist) |
| 2.10 | ✅ Notifications module + push worker (Expo Push API, batching, receipts, invalid-token cleanup, localised text) |
| 2.11 | ✅ Safety: block/unblock, blocked list, reports, account deletion endpoints |
| 2.12 | ✅ **Admin API** (`/api/v1/admin`): admin login + **mandatory TOTP** (enroll/verify, encrypted secret), cookie-based refresh, `AdminJwtGuard`, `AdminRolesGuard`, CORS for the admin origin only; dashboard, reports, users, content, invites, audit log, admins endpoints |
| 2.13 | ✅ Maintenance worker loops calling the `fn_maint_*` procedures on schedule (BullMQ job schedulers, East Africa Time; object deletions removed from storage between claim and complete) |
| 2.14 | ✅ OpenAPI spec published as a build artifact for mobile and admin type generation; reviewed against App Flow (doc 03) so every screen has the endpoints it needs ([review record](07-api-review.md): 10 gaps fixed, incl. change password, profile share link, 426 version gate, hidden posts on the author's grid) |
| 2.15 | ✅ Tests: API e2e for every endpoint (enforced: a route without an e2e call fails `openapi.e2e-spec`); upload security tests (oversized, wrong type, renamed non-image, another user's `mediaId`, expired intent, replayed idempotency key); **authorization sweep** — every endpoint × (owner, other user, blocked, suspended, user token on admin route, moderator on super-admin route) |
| 2.16 | ✅ Dockerfile (multi-stage), `worker.ts`; ✅ CI (lint, typecheck, tests, build — `.github/workflows/backend.yml`); ✅ **UAT deploy done 2026-10-15** (ports 4011 API / 4012 portal / 4013 media on the shared host; image built locally and shipped because the host's `/` is 95% full, migrations over an SSH tunnel — [deploy/uat/README.md](../deploy/uat/README.md)); **still deferred:** Sentry (enabled once its DSN is set — optional until production) and per-route / per-procedure latency (`pg_stat_statements`, `track_functions`), queue metrics, alerts |

**Status: met.** 77 e2e (incl. the spec-driven authorization sweep and upload security), 123 procedure and 48 unit tests pass (2026-10-11, locally); **"runs on UAT" met 2026-10-15**.

**Exit:** the full API runs on UAT and is documented in OpenAPI; all e2e, security and authorization tests pass; a test script uploads a phone photo and gets WebP variants in MinIO with **no GPS metadata**, and the original is not reachable via the nginx media cache; user tokens are rejected on admin routes.

### Phase 3 — Mobile

The Expo app in `mobile/`, built screen by screen against the finished UAT API. Each milestone ends with a **demo on the reference mid-range Android** and an EAS `preview` build.

| # | Task |
|---|---|
| 3.1 | ✅ Foundation (TS strict, Expo SDK 57): **Expo Router** (built on React Navigation; auth stack + tabs separated by `Stack.Protected`), TanStack Query, Zustand, i18next (`en`, `sw`), theme tokens from doc 04 (light/dark), FlashList, expo-image, react-native-svg; jest-expo tests. **Deferred:** Sentry (no DSN yet, local dev only) |
| 3.2 | ✅ API client (timeouts, auth header, `X-App-Version`, error code → localised message) with types generated from the OpenAPI spec (`openapi-fetch`; `npm run api:sync`; every published error code has en/sw text, enforced by tests on both sides) |
| 3.3 | EAS build profiles (✅ Expo account `bmachumu` exists, project owner); Android dev build on the reference device; Android push credentials (FCM via EAS). iOS builds and APNs wait for the Apple account (5.0) |
| 3.4 | ✅ Auth: Welcome, Sign up (**date-of-birth picker + under-18 message**, invite code), Log in, Forgot password; secure token storage; single-flight silent refresh; session restore |
| 3.5 | ✅ Profile: My profile, Edit profile, avatar upload, Settings, language & theme (saved on the phone); onboarding step 1 (photo and bio) |
| 3.6 | ✅ People: Search (debounce, cancel, recent searches), User profile with optimistic Follow, follower/following lists, Onboarding "Find people" |
| 3.7 | ✅ Create flow: permissions, picker/camera, crop, downscale (HEIC → JPEG), caption, upload with progress/retry, draft persistence, posting/processing/failed card |
| 3.8 | ✅ Feed: Home feed (FlashList, reserved aspect ratio, blurhash, infinite scroll, pull-to-refresh, all states, memoised card); profile grid; Post detail; performance pass on the reference Android |
| 3.9 | ✅ Engagement: like button + double-tap animation, debounced optimistic toggle; Comments screen; share sheet, copy link, deep-link routing |
| 3.10 | ✅ Notifications: Activity screen, tab badge, permission onboarding, push handling in all app states |
| 3.11 | ✅ Safety: block/unblock, Blocked accounts, Report sheet, Delete account flow (and the bottom sheet for the ⋯ menus; suspension mid-session signs out) |
| 3.12 | Quality: Maestro E2E of the core loop in CI; PostHog KPI events (sent once its key is set — optional until production); accessibility pass; min-version (`426`) wiring; EAS Update channel |

**Exit:** on the reference Android against UAT, a new user registers (18+), follows someone, posts a photo, likes and comments, receives a push, and blocks/reports a user; liking post #7 re-renders only post #7; a shared link opens the post on another phone; Maestro E2E green.

### Phase 4 — Admin portal

The moderation web app in `admin/`, against the finished admin API.

| # | Task |
|---|---|
| 4.1 | ✅ App setup: React + Vite + TS, shadcn/ui, routing, API client with types from the OpenAPI spec |
| 4.2 | ✅ Auth flow: login, 2FA setup, 2FA code, session expiry |
| 4.3 | ✅ Dashboard (KPI cards from `daily_metrics`, open reports, suspended users, invites remaining) |
| 4.4 | ✅ Reports queue & detail; post view; hide / restore content (a comment is moderated from the report that names it: the admin API has no endpoint to fetch one on its own) |
| 4.5 | ✅ Users list & detail; suspend / reinstate; revoke all sessions |
| 4.6 | ✅ Invite codes; Audit log; Admins management (super-admin only) |
| 4.7 | **Part done 2026-10-15:** the portal is served by nginx on the UAT host (`https://41.59.227.223:4012`, self-signed TLS, `/api` reverse-proxied so the admin cookie stays same-origin). **Still blocked on 5.0:** real certificates, the **IP allowlist** for the portal and `/api/v1/admin/*`, and building it in CI |
| 4.8 | ✅ Playwright E2E in CI: the exit path in one browser session against the real API, with a real authenticator code (6/6 locally, 2026-10-15); fixtures from `npm run e2e:seed` |

**Exit:** from the portal, an admin (with 2FA) resolves a report, hides a post, suspends and reinstates a user, and creates an invite code; each action appears in the audit log; Playwright E2E green.

### R1 scope change — video, carousels, replies, hashtags (added 2026-10-16)

An increment on top of Phases 1–4, built in the same layer order. One epic per feature (S1 video,
S2 carousel, S3 replies, S4 hashtags) and S5 for the defect. Tracker:
[`docs/backlog/r1-scope-change.md`](backlog/r1-scope-change.md).

| # | Task |
|---|---|
| S.0 | ✅ Docs: BRS §6.1 and the new requirements, TRD §5.1 / §9.1 / FD-05…07, App Flow §5–§7.5, Schema §18 |
| S.1 | ✅ Database: 7 migrations, 3 new and 12 changed procedures, 22 procedure tests (145 pass) |
| S.2 | ✅ Backend: carousel and video in `POST /posts`, `GET /tags/:tag/posts`, `GET /comments/:id/replies`, per-kind upload limits, the ffmpeg video worker, REPLY pushes, admin video detail |
| S.3 | ✅ Mobile: carousels, video pick/record and tap-to-play, replies, tappable hashtags and the tag screen, a shared post on screen at once (229 tests pass) |
| S.4 | ✅ Admin portal: numbered carousel photos, a player for a reported video behind *Click to show* |
| S.5 | Device checks on a **new `preview` build** (expo-video is a native module) — list in the tracker |
| S.6 | ✅ UAT deploy (2026-10-19): image with ffmpeg shipped, 7 migrations applied, smoke test green, a real transcode run in the UAT worker |
| S.7 | Defects from the first device run (2026-10-20): videos never played (the media bucket only made `.webp` public), carousel swipes were slow (a nested virtualised list). Fixed in the bucket policy and `PostMedia`; ships as a bucket-policy re-run on UAT plus an EAS Update, no new build |

**Exit:** S.5 ticked on the reference Android against UAT; CI green on GitHub; the commits reviewed.

### Increment A — private accounts and Google sign-in (added 2026-10-27)

Built in the same layer order. Epic **P** is private accounts (BR-PR-04…09, BR-NT-01), epic **G**
is Google sign-in (BR-AC-09…11). P comes first. Tracker:
[`docs/backlog/r1-accounts-privacy.md`](backlog/r1-accounts-privacy.md).

| # | Task |
|---|---|
| A.0 | ✅ Docs: BRS §6.2 and the new requirements, D-13, App Flow, this plan, the tracker. TRD and Schema change with the layer that changes them |
| A.1 | P · Database: `users.is_private`, `follow_requests`, the visibility rule in every procedure that reads posts or lists, follow requests and their notifications |
| A.2 | P · Backend: follow returns `REQUESTED` for a private account; request list, accept, decline, cancel; remove follower; `isPrivate` on profile and `PATCH /me`; push text |
| A.3 | P · Mobile: Settings → Private account; the private profile; Requested button; Follow requests screen; remove follower; Activity rows |
| A.4 | P · Admin portal: Private shown on the user detail |
| A.5 | G · Google Cloud OAuth client (owner, free): a Web client, and an Android client with the package and the EAS signing SHA-1 |
| A.6 | G · Database and backend: `user_identities`, nullable password, `POST /auth/google`, connect Google from Settings, Google re-auth for delete account |
| A.7 | G · Mobile: native Google sign-in on Welcome, the first-time form (username, date of birth, Terms), connect from Settings; **a new `preview` APK** |
| A.8 | UAT deploy, then device checks on the new APK |

**Exit:** the device checks in the tracker ticked on the reference Android against UAT; CI green; the commits reviewed.

### Increment K — Kidili (added 2026-10-31)

BRS §6.3. One **stage** per epic, in **priority order** — cheapest and most reusable first, the
feature that waits on an outside decision last. Every stage runs the layer order on its own slice:
**design** (any screen not yet on the canvas) → **database** → **backend** → **mobile** → **admin
portal** → **UAT deploy and device checks**. A stage is Done when its exit gate passes; the next
starts then. Stories inside a stage keep the BRS MoSCoW: Musts first (§2.3).
Tracker with every task, its priority and its column: [`docs/backlog/kidili.md`](backlog/kidili.md).

| Priority | Stage | Epic | Requirements | Why this place |
|---|---|---|---|---|
| — | **K.0** | Docs and design | BRS §6.3 | ✅ Docs 2026-10-31; ✅ canvas approved 2026-10-31; ✅ questions Q-K1…Q-K8 answered 2026-11-01 |
| **P1** | **K1** | Kidili brand & navigation | BR-BN-01…05, BR-FD-13 | Mobile only, no new data; every later stage lands in the new shell |
| **P2** | **K2** | The Ocean | BR-OC-01…06 | Reuses the video posts R1 already has; one feed and view counts |
| **P3** | **K3** | Stories | BR-ST-01…08 | Reuses the media pipeline; adds expiry |
| **P4** | **K4** | Udaku rooms | BR-UD-01…11 | New tables, no new infrastructure (push, not real time) |
| **P5** | **K5** | Chat | BR-CH-01…10 | Needs the new real-time gateway (TRD §19.2); story replies (BR-ST-07) land here |
| **P6** | **K6** | Shops | BR-SH-01…16 | Largest; payments wait for the provider (D-21), so K6a–K6c and K6e are built first, K6d last |

| # | Task | Layer |
|---|---|---|
| K.0 | ✅ Docs: BRS §6.3 (D-14…D-21, BR-BN/OC/ST/UD/CH/SH, NFR-09…11), App Flow §16, Design Brief §15, TRD §19, Schema §20 (draft), this plan, the tracker, 00 and 08 | docs |
| K.0.b | ✅ Canvas approved by the owner (2026-10-31); Q-K1…Q-K8 answered (2026-11-01): the proposed answers, and no commission for now (D-22) | owner |
| **K1.1** | ✅ Tokens: Kidili palette light + dark, AA test for every pair; Nunito 900 for the wordmark | mobile |
| K1.2 | ✅ Logo, wordmark, app icon, adaptive and monochrome icons, splash; `name: "Kidili"` in `app.json`; store texts | mobile |
| K1.3 | ✅ Tab layout Home · Udaku · + · Chat · Profile; Home top tabs (Posts live; Stories, Ocean, Shops as "coming soon" until their stage); Search and bell in the header; Activity and Search keep their screens | mobile |
| K1.4 | ✅ Restyle Posts feed, post detail, comments, New post (one screen), profile, Create menu (items enabled stage by stage) | mobile |
| K1.5 | ✅ Saved posts (C): `saved_posts`, save/unsave, Saved on the profile | db · api · mobile |
| K1.6 | ✅ Kidili in push titles, share-link page, emails; portal name and colours | api · admin |
| K1.7 | New `preview` APK; UAT deploy; device checks K1 | deploy |
| **B** | ✅ **Baraza redesign** (owner: "not look like we copied Instagram"; canvas approved 2026-11-03): Design Brief §16 — dock, pills, greeting, post card with chips, comments as bubbles, profile cover and mosaic, Create tiles, Ocean glass; mobile only, EAS Update | mobile |
| **H** | **A human touch** (owner: the UI feels "created by a robot", 2026-11-05): Design Brief §16.14 — hand-drawn doodles, one empty state, copy in a person's voice (en, sw), Welcome picture, two-line greeting, labelled New post tiles; Review; on the phone over EAS Update `3e707594` (2026-11-05), device checks H.a–e next | mobile |
| I.1 | ✅ Enlarge a photo on the post (owner's list of improvements, 2026-11-04): full screen, pinch and double-tap zoom, swipe to close; mobile only, EAS Update | mobile |
| I.2 | Icons instead of emoji and typed symbols (app review, 2026-11-09): Your rooms previews, chat ticks and the poll vote use the app's icons; the portal's back links, verified mark, menu tick and empty report queue use lucide; push text and API docs in words; rule (emoji only where users react or write) in Design Brief §4.4; Review; on UAT and over EAS Update `cfd234a7` (2026-11-09), new `preview` APK; device check I.b | mobile · admin |
| I.3 | Fix (owner, 2026-11-11): opening or joining an Udaku room with a photo or video post closed the app — the room card gave the media no author; the host is now the author, and `PostMedia` takes only what it uses; Review; on the phone over EAS Update `31a1f90b` (2026-11-12) | mobile |
| I.4 | Profile without the purple cover (owner, 2026-11-12): photo with the name beside it, + and ☰ at the top right; purple stays elsewhere; Design Brief §16.8; Review; on the phone over EAS Update `31a1f90b` (2026-11-12) | mobile |
| I.5 | Fix (owner, 2026-11-12): "Replied to your story" in a chat bubble wrapped a few letters a line beside the thumbnail; the label now keeps its width; Review; on the phone over EAS Update `07a2d5e3` (2026-11-18) | mobile |
| I.7 | Fix (owner, 2026-11-18): sending a chat photo showed one grey box over the whole chat, and a photo could not carry words. The waiting box is photo-sized, your own photo shows at once, and a picked photo waits above the box for a caption; the API keeps the caption. Review; on UAT (API delta) and the phone over EAS Update `fae348db` (2026-11-19); device check I.d | mobile · api |
| I.8 | Fix (owner, 2026-11-19): the portal was hard to use and some list pages hid their details. Lists scroll with the page (no more cut-off box), Reports shows what was reported and the reporter’s words, Users shows email and joined, rows open on a click; the portal takes the Kidili look (purple sidebar, cream, Nunito, avatars). Design Brief 3.8 §13.1. Review; on UAT 2026-11-20 |
| I.9 | Owner, 2026-11-20: disable MFA for now. `ADMIN_TOTP_REQUIRED=false` (local and UAT; refused in production) lets an admin who has set up an authenticator in with the password alone; a new admin still enrols once (the database insists). TRD 1.23 AP-04. Review; on UAT 2026-11-20 with 2FA switched off there |
| I.10 | Owner, 2026-11-20: the sign-in form on the right with a social-media picture of Kidili on the left; the content pages white, not cream, and nicer. Design Brief 3.9 §13.1. Review; on UAT 2026-11-20 | admin |
| I.11 | Owner, 2026-12-01: a super-admin types a new password for an app user or another admin, on local and UAT only (`ADMIN_SET_PASSWORDS`, refused in production). TRD 1.25 AP-09, Schema §31. Review; on UAT 2026-12-01; portal check I.g | db · api · admin |
| **K2.1** | ✅ `post_views`, `fn_record_post_view`, `fn_get_ocean_feed`, procedure tests | db |
| K2.2 | ✅ `GET /ocean`, `POST /posts/:id/view`, e2e | api |
| K2.3 | ✅ Ocean pager, one player, sound, rail, preload rule; ✅ comments as a sheet over the video (K2.3b, 2026-11-03) | mobile |
| K2.4 | ✅ Views on the portal's post detail; ✅ UAT deploy and EAS Update (2026-11-03); ✅ fixes from the first device run (K2.6); ✅ comment input above the keyboard in the Ocean (K2.7); device checks K2 | admin · deploy |
| **K3.1** | Draw the story camera and text tool | design |
| K3.2 | ✅ `stories`, `story_views`, procedures, expiry job, tests | db |
| K3.3 | ✅ `/stories` endpoints, upload `kind: STORY`, media deletion in the worker, e2e | api |
| K3.4 | ✅ Stories tab, viewer, create, rings on avatars, viewers list | mobile |
| K3.5 | ✅ Reported stories in the portal; UAT deploy; device checks K3 | admin · deploy |
| **K4.1** | ~~Draw the host's composer, poll and room settings~~ — skipped at the owner's request (2026-11-04), as K3.1 was; the screens follow App Flow §16.6 and Baraza | design |
| K4.2 | ✅ Room tables and procedures, tests | db |
| K4.3 | ✅ `/rooms` endpoints, push fan-out with coalescing, e2e | api |
| K4.4 | ✅ Udaku tab, room, join / react / vote / mute, Start a room, host composer | mobile |
| K4.5 | ✅ Portal Udaku rooms page (hide post, close room, verify); UAT deploy; device checks K4 | admin · deploy |
| **K5.1** | ✅ Real-time gateway: Socket.IO + Redis adapter, auth, nginx upgrade on UAT, load check (NFR-10) | api · deploy |
| K5.2 | ✅ Conversation and message tables and procedures (requests, read state, client id), tests | db |
| K5.3 | ✅ Chat REST + events, chat pushes, story replies (BR-ST-07), e2e | api |
| K5.4 | ✅ Chats list, conversation, attachments, sending queue, Requests, Message from profile and product | mobile |
| K5.5 | ✅ Reported messages in the portal; UAT deploy; device checks K5 | admin · deploy |
| **K6a** | Sellers: draw nothing new (canvas has it); `seller_applications`, `sellers`, private ID storage, apply endpoints, Apply to sell screens, portal **Seller applications** | db · api · mobile · admin |
| **K6a.2** | ✅ Apply to sell starts with the applicant's **Lipa merchant account** (owner, 2026-11-18): the API signs in to Lipa, the form starts from Lipa's details, the name and NIDA number are Lipa's; one Lipa account per shop; the portal shows the account. Database (Schema §29), API (TRD 1.21), app and portal (App Flow 1.24). Checked against the live Lipa (`ef7ea86`); **on UAT 2026-11-18** with K6b, the API host reaching Lipa; device check K6.a next | db · api · mobile · admin |
| **K6b** | Catalogue: products, options, stock, media, Shops tab and product page, portal **Products** (drawing skipped, as K3.1 and K4.1: the screens follow Baraza). ✅ database (Schema §28), ✅ API (TRD 1.20), ✅ app (App Flow 1.22), ✅ portal; **on UAT 2026-11-18** (EAS Update 8e91093f), device check K6.b next. Product tags on posts, stories and the Ocean stay in K2.4; a product card in a chat comes later | all |
| **K6c** | Cart, per-shop checkout, orders and their states, My orders, seller order handling ([design 11](11-payment-design.md) §4–§6). ✅ database (Schema §30), ✅ API, ✅ app (App Flow 1.29), 2026-11-20 / 23; not on UAT | all |
| **K6d** | Payments through the **Jamii billing gateway** (D-24, answers D-21): push, card and QR, paid straight into the seller's Lipa account, no payouts or ledger (D-23); fake provider first. ✅ database, ✅ API and worker (against a gateway stand-in), ✅ app, 2026-11-23. The real gateway waits for Kidili's own credentials (tracker P0.2–P0.4) | db · api · mobile |
| **K6f** | Delivery tracking (owner, 2026-11-20): shop delivery agents, collected / on the way / delivered, the buyer's handover code. ✅ database, ✅ API, ✅ app without location, 2026-11-23; live location needs `expo-location` and a new preview build (tracker P5) | all |
| **K6e** | Portal **Orders** and **Payments**: problems, refunds recorded, held payments, unlock handover (tracker P4). ✅ portal (App Flow 1.30), 2026-11-24; ✅ on UAT with the fake provider 2026-11-24 (P6.1); device checks K6.c–K6.k next | admin · deploy |
| **K6g** | Receipts (a PDF to download, or text to share) for the buyer and the seller, delivery state in My orders, the seller's **Sales summary** per day and **Transactions** from the moment an order is placed (owner, 2026-12-02; tracker P8). ✅ database (Schema §34), ✅ API (TRD 1.26), ✅ app (App Flow 1.36), 2026-12-02; ✅ on UAT 2026-12-03 (EAS Update 33e7584c) | db · api · mobile |

**Exit (each stage):** its device checks in the tracker ticked on the reference Android against
UAT; CI green; the commits reviewed; the docs the stage touched updated (TRD §5, Schema §20 → a
"Changes in version" section, App Flow §16 where the build differs).
**Exit (increment K):** all six stages Done, K6d included (D-21 was answered by D-24 on 2026-11-20).

### Phase 5 — Release readiness

| # | Task |
|---|---|
| 5.0 | Production prerequisites (deferred from Phase 0, D-12): production servers in the Tanzanian data centre (Linux, Docker + Compose, firewall, SSH keys, static IPs, separate disks for PostgreSQL, MinIO and backups); domain + DNS + `admin.` sub-domain; accounts: Apple Developer (+ an iPhone as second reference device), Google Play Console, Sentry, PostHog, transactional email provider; office IP addresses for the admin allowlist |
| 5.1a | **iOS pass:** iOS build via EAS, APNs push credentials, run the Maestro core loop and a manual check (incl. HEIC photo upload) on the iPhone; fix iOS-only issues |
| 5.1b | **Maestro core loop in CI** (deferred from 3.12.a, 2026-10-15): either an Android emulator in GitHub Actions with a Gradle debug build, or Maestro Cloud. Both need a decision this phase pays for anyway (build signing, a paid account) |
| 5.1 | Production on our servers (Docker Compose: API, worker, PG 18, Redis, MinIO, nginx with TLS + media cache, admin portal + IP allowlist); secrets; firewall; disk and container-health alerts |
| 5.2 | Backups: pgBackRest (daily + WAL archiving for PITR) with an off-server copy; MinIO mirror; **restore drill** with runbook |
| 5.3 | k6 load test (10× pilot, 10k-DAU model); fix regressions |
| 5.4 | ✅ Security review: OWASP API Top 10 checklist, `SECURITY DEFINER` review (search_path set on every function, no dynamic SQL), dependency audit, log redaction check — **done 2026-10-21** as a code review ([doc 09](09-security-review.md)): 3 findings fixed (logs scrubbed at any depth, `TRUST_PROXY` for rate limits behind nginx, Prisma 7.10.1), CI now audits dependencies, 4 risks accepted. No penetration test |
| 5.5 | PostHog dashboard numbers cross-checked against `daily_metrics` |
| 5.6 | Swahili copy review |
| 5.7 | App store assets; **18+ age rating**; privacy labels / Data Safety; TestFlight and Play internal testing |

**Exit:** deployment checklist (Spec §15) complete; restore tested; all E2E suites green; load test within TRD §14 budgets.

### Phase 6 — Private pilot

The pilot is the only stage paced by real users rather than by build speed: it runs until the users have had a fair chance to complete the core loop (BO-1 measures each user's first week).

| Stage | Activity |
|---|---|
| Start | Onboard 10 invited adult users (TestFlight / Play internal testing); invite codes created in the admin portal; admin on call. |
| Throughout | Check the admin dashboard daily; triage crashes within 24 h; handle reports within 24 h; ship fixes via EAS Update or new builds as needed. |
| Mid-pilot | Mid-pilot interviews (5 users): onboarding, posting on weak networks, **appetite for Reels**. |
| End | Pilot review: KPIs vs BRS §10, incidents, cost actuals, feedback. **Go / no-go for R1.1 and R2 planning.** |

**Exit (Release 1 acceptance):** all Spec §17 criteria pass and ≥ 8/10 users completed the core loop (BO-1).

## 5. Acceptance-criteria traceability

| Spec §17 criterion | Phases | Verified by |
|---|---|---|
| New user can register and log in (18+) | 1, 2, 3 | Procedure + API tests, Maestro |
| Users can find and follow each other | 1, 2, 3 | Procedure tests, Maestro |
| Photo uploads go directly to object storage | 2, 3 | Integration test (API never receives bytes) |
| Published posts appear in followers' feeds | 1, 2, 3 | Procedure tests, Maestro |
| Like/unlike works | 1, 2, 3 | Procedure tests, Maestro |
| Comments created/deleted by owner | 1, 2, 3 | Procedure + authz tests |
| Follow/like/comment create notifications | 1, 2, 3 | Procedure tests, device demo |
| Blocking changes visibility/interactions | 1, 2, 3 | Procedure tests, authz sweep (2.15) |
| Reports appear in admin moderation | 2, 4 | Playwright + demo |
| Admin can hide content / suspend account | 2, 4 | Playwright + audit log |
| Users can delete content and initiate account deletion | 1, 2, 3 | API tests |
| Database restoration tested | 5 | Restore drill record |
| Errors and failed jobs are observable | 2, 5 | Sentry + queue dashboard |
| A post of up to 10 photos, or one video ≤ 60 s, publishes and plays (BR-CT-07…10) | S | Procedure + e2e tests, device check S.5.a–d |
| Replies one level deep, counted and notified (BR-FD-08/09) | S | Procedure tests (counter drift 0), device check S.5.e–f |
| A hashtag opens its posts, within the feed's visibility rules (BR-FD-10/11) | S | Procedure + e2e tests, device check S.5.g |
| A shared post is on screen at once (BR-FD-12) | S | Procedure test, mobile test that fails without the fix, device check S.5.b |

## 6. Post-MVP roadmap (directional)

| Release | Key work | Entry criteria |
|---|---|---|
| **R1.1 — Public launch** | Open sign-up + email verification; illegal-content hash matching (**now video too**); PgBouncer; public store release; low-data mode; re-check video storage cost against NFR-07 | Pilot go decision |
| **R2 — Reels** | *Video upload, one 720p rendition and video moderation are R1 since 2026-10-16; the vertical feed, preloading and view counts are R1 as The Ocean since 2026-10-31 (K2).* What is left: resumable multipart upload; an HLS ladder (360p/720p); trim and cover choice; data-saver setting | R1.1 stable; video storage/CDN cost model approved |
| R3 — Discovery | Explore page, @mentions, trending hashtags, better search. *Plain hashtags are R1 since 2026-10-16.* **AI/ML features will be designed in a separate document before R3.** | ≥ 1,000 DAU |
| R4 — Scale & engage | *Stories and one-to-one chat are R1 since 2026-10-31 (K3, K5).* Group chats, multiple API instances, read replica | Measured triggers (TRD §17) |

Each release follows the same model: layer order docs → database → backend → mobile → admin portal, built in agile increments by epic.

## 7. Risks & mitigations (delivery)

| Risk | Impact | Mitigation |
|---|---|---|
| **API gaps found only when mobile starts** (layer-by-layer order means screens come last) | Rework in Phases 1–2 | Task 2.14 reviews the OpenAPI spec against every App Flow screen before Phase 2 exits; gaps found later become backlog stories fixed straight away in the lower layer (§2.1). |
| **Stored procedures slow delivery** (PL/pgSQL less familiar, more tests) | Phase 1 slips | Reference implementations in Schema §8 as templates; Claude Code drafts procedures and tests; every procedure reviewed (`/code-review`) and covered by integration tests. |
| **Drift between procedures and code, or deploy-order bugs** | Production errors | Source files + migrations + CI drift check; expand → contract signatures (TRD §6.3). |
| **Debugging inside the database is harder** | Slower incident fixes | Every `JA` error logged with the procedure name; `pg_stat_statements` + `auto_explain` in UAT; integration tests reproduce bugs. |
| **Self-hosting adds operations work** (backups, upgrades, disks, security patches, uptime) | Outages or data loss | One Docker Compose stack per environment; pgBackRest + off-server copy; restore drill (5.2); disk/health alerts; written runbooks; PostgreSQL 18 image pinned (fallback: `uuidv7()` SQL function on PG 17). |
| **Single engineer** (bus factor 1, no second reviewer) | Knowledge loss; unreviewed mistakes | Everything in docs, ADRs and the backlog; Claude Code review on every PR; CI gates (tests, drift check, security checks) cannot be skipped. |
| NestJS 12 / Prisma ESM / TypedSQL friction | Phases 1–2 slip | Time-box it; fall back to `$queryRaw` tagged templates with hand-written types. |
| Admin portal scope grows | Phase 4 slips | Fixed screen list (Design Brief §13); shadcn/ui components; wireframe-level design. |
| HEIC handling on iOS | Upload failures | Client converts to JPEG; worker supports HEIF (covered by worker tests with HEIC samples in 2.7); test on a real iPhone in Phase 5 (5.1a). |
| App store review (UGC + 18+) | Pilot start slips | Pilot via TestFlight/Play internal testing; UGC features done in Phases 3–4; age rating set in Phase 5. |
| Latency from Kenya to Tanzanian servers | Slower app for Kenyan users | Measure from Nairobi during the Phase 2 UAT deploy; add a third-party CDN in front of nginx if image loading is slow. |

## 8. Scope-cut order (bottom of the backlog)

If priorities change, these stories are dropped first, in this order: 00) from increment K, the Could and Should stories first — room post views, story viewers list, typing indicators, delete-for-everyone, product tags — then whole stages from the bottom of the priority list (K6d waits on D-21 anyway); K1 is never cut once started, because every later stage lands in its shell · 0) from the R1 scope change, if the pilot must start sooner: video (S1) first — it is the only part with a running cost and a new build — then hashtags (S4), replies (S3), carousels (S2); the defect fix (S5) is never cut · 1) Caption edit (C) · 2) followers/following lists (S) · 3) password reset (S — admins trigger resets manually) · 4) admin "Admins" management page (super-admin manages admins via a seed/SQL script during the pilot) · 5) dashboard trend charts (keep KPI numbers) · 6) dark mode.

**Never cut:** 18+ enforcement, auth security, stored-procedure authorization tests, EXIF stripping, block/report, admin portal core (login + 2FA, reports, hide, suspend, audit log), account deletion, backups + restore test.

## 9. Immediate next steps

> **Since 2026-10-27:** production is on hold (D-13) and increment A is the current work — see §1.0a.
> **Since 2026-10-31:** the app becomes Kidili (§1.0b). In order:
> 1. ✅ K.0 docs (this version of every document, and [backlog/kidili.md](backlog/kidili.md)).
> 2. ✅ **K.0.b** — the [design canvas](https://claude.ai/artifact/9X3qXrP46Z5piDjwbFzr9p) approved (2026-10-31); Q-K1…Q-K8 answered (2026-11-01, D-22).
> 3. ✅ Built and on UAT (Review): K1, K2, B, I.1, K3 Stories, K5 Chat — device checks for all of them on the phone.
>    I.2 (icons instead of emoji, 2026-11-09) is built (Review), on UAT and on the phone (EAS Update `cfd234a7`); a new `preview` APK (EAS [3ce8a1b1](https://expo.dev/accounts/bmachumu/projects/jamii-air/builds/3ce8a1b1-2c79-4212-b11a-aa7b5cff6138), 1.0.1, from 865d216) carries everything to date for new testers. Device check I.b next.
> 4. **Now (2026-11-04, the owner's request):** **K4 Udaku rooms** — K4.2 database ✅, K4.3 API ✅, K4.4 app ✅, K4.5 portal ✅ (UAT deploy waits for the owner's go); then **K6 Shops** K6a (database ✅, API ✅, app ✅, portal ✅, on UAT ✅; device check K6.a next) → **K6b (2026-11-18: database ✅, API ✅, app ✅, portal ✅; UAT next)** → **K6a.2 Lipa merchant sign-in on Apply to sell (2026-11-18: database ✅, API ✅, app ✅, portal ✅; UAT next, with K6b — needs `LIPA_MERCHANT_SHOP_AUTH` on the host and a route to Lipa)** → **K6c, K6d, K6f (2026-11-20 / 24: database ✅, API ✅, app ✅, portal ✅, on UAT with the fake provider ✅ 2026-11-24; [tracker](backlog/k6-payments-delivery.md))** → device checks K6.c–K6.k → the real gateway once Kidili's credentials arrive (P6.2).
> 5. Beside it: A.8 device checks for private accounts; Google sign-in when A.5 arrives.
> 5a. **K6 P8:** receipts, Sales summary and Transactions built 2026-12-02, on UAT 2026-12-03 (EAS Update 33e7584c); next the device checks K6.o–K6.r.
> 6. Waiting on the gateway team: Kidili's own gateway credentials and answers Q-G1…Q-G11 (tracker P0.2–P0.4; D-21 answered by D-24).

1. ✅ Phase 0 complete: BRS signed off, documents approved, decisions D-7…D-12 recorded, repo on GitHub.
2. ✅ **Phase 1 · Database** built and tested locally (tasks 1.1–1.14).
3. ✅ **Phase 2 · Backend** built and tested (tasks 2.1–2.16); **deployed to UAT 2026-10-15**.
4. **Close Phases 1–4** (Review → Done):
   - ✅ `main` pushed; **all four workflows green at `59e4527` (2026-10-16)** — Database, Backend, Mobile, Admin, plus the Admin E2E job that drives the portal in a real browser;
   - **review the commits** — the one gate left for all four phases;
   - make the four checks required in `main`'s branch protection;
   - create the board: `gh auth refresh -s project`, then `node docs/backlog/create-github-issues.mjs <backlog file>`. Until then the backlog files are the tracker. (`gh` is installed now.)
   - ✅ the image is rebuilt and run on every UAT deploy, so the `.env` loading fix (`c0d837c`) is confirmed in containers.
5. ✅ **Phase 3 started:** designs approved ([design canvas](https://claude.ai/artifact/U9EUjyBSEbuL8as26BwFtw)); 3.1 foundation built.
6. ✅ 3.2 typed API client built.
7. ✅ 3.3 EAS builds: profiles, project linked, FCM credentials; the Android dev build runs on the reference device against the local API over plain HTTP (purely development, no HTTPS for now).
8. ✅ 3.4 auth built: Sign up (date of birth, under-18 message, invite code), Log in (incl. cancel a scheduled deletion), Forgot password; refresh token in secure storage, one refresh at a time, session restore at launch. 
9. ✅ 3.5 profile and Settings built (avatar upload end to end locally); phone check after a new dev build.
10. ✅ 3.6 People built: search, user profiles with optimistic follow, follower lists, onboarding Find people. 
11. ✅ 3.7 Create flow built: pick or take a photo, crop, caption, share with progress, retry and saved drafts; checked end to end against the local stack. 
12. ✅ 3.8 Feed built: home feed, post detail, profile grids, delete own post. 3.1–3.8 all checked on the reference Android (2026-10-13), after fixing photo uploads to go natively from disk.
13. ✅ 3.9 Engagement built: like (button and double-tap, debounced, optimistic, only that card re-renders), Comments screen (send with retry, delete, counter), share sheet and Copy link (post and profile), deep links `/p/:id`, `/u/:username` and `jamiiair://` that wait for log-in. The phone check (3.9.e) needs a new dev build for `expo-clipboard`.
14. ✅ 3.10 Notifications built: Activity tab (New / Earlier, Follow back, marks read after 1 s), unread badge, onboarding step 3 and a Settings row to turn pushes on, pushes in every app state (foreground toast, tap opens the post or profile), log-out removes this phone's push token. Phone checks 3.9.e and 3.10.e go together on one new dev build. Tracker: [`docs/backlog/phase-3-mobile.md`](backlog/phase-3-mobile.md).
15. ✅ 3.11 Safety built: the ⋯ menus became a bottom sheet (Report, Copy link, Unfollow, Block); block / unblock from posts, profiles and Settings → Blocked accounts; the Report sheet for posts, comments and accounts, then the offer to block; Delete account (password, 30-day grace, Welcome says when); a suspension noticed mid-session signs out and Welcome explains. Checked against the local API; the phone check 3.11.e joins 3.9.e and 3.10.e (no new native module). **Next:** 3.12 (Quality).

16. ✅ **R1 scope change built (2026-10-18):** video posts, carousels, replies, hashtags, and the fix for a shared post not appearing — every layer, every suite green locally ([tracker](backlog/r1-scope-change.md)). **Next:** push and let CI run; a new `preview` build (`npm run build:preview`, expo-video is native); rebuild and redeploy the UAT image with ffmpeg and run the 7 migrations; then the device checks S.5. The first device run found two defects, fixed as S.7 (2026-10-20); both shipped to UAT the same day (bucket policy + EAS Update). **Next:** S.5.a and S.5.d again on the phone.
17. ✅ **5.4 Security review (2026-10-21)** — [doc 09](09-security-review.md). The database sweep found nothing (all 97 procedures pin `search_path`, no dynamic SQL, least privilege held by tests). Three fixes: secrets and addresses could reach the logs (now scrubbed at any depth and inside strings); behind a proxy every client would share one rate limit (now `TRUST_PROXY`); 4 high advisories in the `prisma` CLI (7.10.1). CI now fails on a critical vulnerability in shipped dependencies. Deployed to UAT on 2026-10-22 with `TRUST_PROXY` set to the stack's Docker network and checked from outside ([deploy README](../deploy/uat/README.md)). **Next:** at the next APK, take the held-back Expo patch ([mobile README](../mobile/README.md)).
