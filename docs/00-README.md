# Jamii Air — Project Documentation Index & Pre-Project Review

| | |
|---|---|
| **Project** | **Kidili** (code name Jamii Air) — post, chat and shop: photo and video posts, The Ocean, Stories, Udaku rooms, one-to-one chat and Shops |
| **Phase** | **Kidili, increment K** (BRS §6.3, D-14…D-22). Built (Review) by 2026-11-04: K1 brand & navigation, K2 The Ocean, the Baraza redesign, **K3 Stories** and **K5 one-to-one Chat** (with a live Socket.IO gateway), each through database → API → app → portal. All of it is on UAT and the phone since 2026-11-04 (EAS Update `fcad203f`); device checks next. Still to build: K4 Udaku rooms, K6 Shops (payments blocked by D-21). Production on hold (D-13). **Current tracker: [Increment K](backlog/kidili.md)** |
| **Doc version** | 2.2 — 2026-11-04 (status: Stories and Chat built; BRS unchanged; App Flow 1.15, TRD 1.17, Schema 1.12, Plan 1.50) · 2.1 — 2026-11-01 (Kidili: canvas approved, open questions Q-K1…Q-K8 answered, D-22 no commission for now; BRS 1.5, App Flow 1.6, TRD 1.12, Schema 1.7, Plan 1.25) · 2.0 — 2026-10-31 (BRS §6.3: the app becomes **Kidili** — Stories, The Ocean, Udaku rooms, Chat, Shops; D-14…D-21; BRS 1.4, TRD 1.11, App Flow 1.5, Design Brief 2.0, Schema 1.6, Plan 1.24; tracker [backlog/kidili.md](backlog/kidili.md)) · 1.9 — 2026-10-27 (BRS §6.2: private accounts and Google sign-in, D-13 production on hold; BRS 1.3, App Flow 1.4, Plan 1.23; tracker [backlog/r1-accounts-privacy.md](backlog/r1-accounts-privacy.md)) · 1.8 — 2026-10-18 (R1 scope change, BRS §6.1: video posts, carousels, replies, hashtags; BRS 1.2, TRD 1.8, App Flow 1.3, Schema 1.4, Plan 1.19; tracker [backlog/r1-scope-change.md](backlog/r1-scope-change.md)) · 1.7 — 2026-10-14 (TRD 1.7 and Design Brief 1.3: mobile stack and motion as built; Plan 1.18: status after 3.11; Phase 3 decisions in the [Phase 3 backlog](backlog/phase-3-mobile.md#decisions-taken-during-phase-3)) |
| **Prepared by** | Senior Software Engineer |
| **Source guidelines** | `instagram_mvp_technical_specification_10_users.pdf` (the "Spec"), `application-consideration.txt` (the "Guidelines") |

---

## 1. Document set

Read in this order. Every later document builds on the decisions in the earlier ones.

| # | Document | Answers the question | Primary audience |
|---|---|---|---|
| 01 | [Business Requirements Specification (BRS)](01-business-requirements-specification.md) | *Why* are we building this, for whom, and what must it achieve? | Founders, product, stakeholders |
| 02 | [Technical Requirements Document (TRD)](02-technical-requirements-document.md) | *How* will the system be built, and to what technical standard? | Engineering |
| 03 | [App Flow Document](03-app-flow-document.md) | *What* does the user (and admin) see and do, screen by screen? | Product, design, engineering, QA |
| 04 | [Design Brief](04-design-brief.md) | What should Jamii Air (and the admin portal) look and feel like? | Whoever produces the designs (engineer + Claude Code), engineering |
| 05 | [Backend Schema Document](05-backend-schema-document.md) | What is stored, where, and which stored procedures operate on it? | Backend engineering |
| 06 | [Implementation Plan](06-implementation-plan.md) | In what order do we build it, and how do we know each step is done? | Whole team |
| 07 | [API Review](07-api-review.md) | Does every screen have the endpoints it needs? (Plan task 2.14 record) | Engineering |
| 08 | [Release Readiness Tracker](08-release-readiness-tracker.md) | What is left that is **not** writing code: accounts, costs, manual checks, decisions, ops | Owner |
| 09 | [Security Review](09-security-review.md) | What was checked for security, what it found, what was fixed and what is accepted (Plan task 5.4 record) | Engineering, owner |
| 10 | [Payment gateway integration](10-payment-integration.md) | What does the Jamii billing gateway expect on the wire (bills, push, card, callback), as the ordering platform uses it, and how does Kidili call it? | Engineering, the gateway team |
| 11 | [Cart, payment and delivery design](11-payment-design.md) | How do the cart, checkout, payment states, live payment tracking and delivery agents work? (D-23, D-24) | Engineering, owner |
| 12 | [Payment security](12-payment-security.md) | What must the payment, callback and delivery-tracking code protect, against what, and how? | Engineering, owner |
| 13 | [Payment review](13-payment-review.md) | Why UAT sends no prompt, what was wrong in payments, what is fixed and what is still needed? (2026-12-01) | Engineering, owner |
| — | [Backlog trackers](backlog/) — the to-do lists, one per phase or increment; **current: [Increment K — Kidili](backlog/kidili.md)** | What is being built now, in what priority, and what state each task is in | Whole team |
| — | [User design](user_design/) and the [Kidili design canvas](https://claude.ai/artifact/9X3qXrP46Z5piDjwbFzr9p) | What the owner's designer submitted, and the screens drawn from it (Design Brief §15) | Product, engineering |

## 2. Release numbering

| Release | Name | Contents |
|---|---|---|
| **R1** | **MVP — private pilot** (as **Kidili** since 2026-10-31) | Accounts, profiles, follow, photo and video posts, carousels, feed, likes, comments and replies, hashtags, share link, notifications, block/report, private accounts, Google sign-in, **admin portal (web)**; since BRS §6.3: **The Ocean, Stories, Udaku rooms, one-to-one Chat, Shops** |
| R1.1 | Public launch | Open sign-up, email verification, store release, illegal-content hash matching |
| **R2** | **Reels** | What the Ocean does not yet have: HLS ladder, trim, cover choice, resumable upload |
| R3 | Discovery | Explore, mentions, trending hashtags; AI/ML features (to be planned separately) |
| R4 | Scale & engage | Group chats, horizontal scaling |

## 3. Stakeholder decisions (2026-10-09)

| # | Decision | Effect on the documents |
|---|---|---|
| D-1 | **Reels are in Release 2**, not in the MVP (Release 1). | Releases renumbered as above. The media model stays video-ready so R2 adds video without restructuring. |
| D-2 | **React Native** (with Expo) for mobile. | TRD §3. |
| D-3 | **Prisma** for schema, migrations and simple CRUD; **raw SQL and PostgreSQL stored procedures for most activities** and all complex queries. | New data-access strategy (TRD §6); full stored-procedure catalogue and conventions (Schema §6–§8); stored procedures are built phase by phase (Plan §3). |
| D-4 | **AI/ML is out of the MVP.** | All ML requirements, impression logging (`user_events`, `POST /events`) and the ML roadmap removed. Plain product analytics (KPIs) remain. AI/ML will be planned in its own document later. |
| D-5 | **Admin uses a separate website (admin portal).** | New `admin/` web app; separate `admin_users` table with 2FA; admin API under `/api/v1/admin`; admin portal flows (App Flow §15) and design (Design Brief §13); admin portal built in Phase 4 of the plan. |
| D-6 | **Minimum age is 18.** | Date of birth collected at sign-up and checked server-side (inside `fn_register_user`); app-store age ratings set accordingly. |

## 3a. Stakeholder decisions (2026-10-10)

| # | Decision | Effect on the documents |
|---|---|---|
| D-7 | **Market: Tanzania and Kenya; app in English + Swahili** (answers Q-2). | Confirms the BRS persona and the `en` / `sw` i18n requirement. |
| D-8 | **Pilot registration is invite-code only** (answers Q-3). | Confirms invite codes (`invite_codes`, admin portal Invite codes page); open sign-up stays an R1.1 feature flag. |
| D-9 | **Self-hosted on our own servers in a data centre in Tanzania, using Docker Compose. No Cloudflare for now** (answers Q-4). | UAT and production run as Docker Compose stacks: API, worker, **PostgreSQL 18 (self-managed)**, Redis, **MinIO** for photos, and **nginx** for TLS, reverse proxy, the media cache (the "CDN" in these documents) and the admin portal's static files. TRD §2, §8, §16, §17; Plan Phases 0, 2, 4, 5. |
| D-10 | **Admin portal protected by an IP allowlist** (replaces Cloudflare Access). | nginx only serves `admin.<domain>` and `/api/v1/admin/*` to allowlisted IP addresses (office network), on top of admin login + mandatory 2FA. TRD §8, App Flow §15. |
| D-11 | **Team: 1 engineer building with Claude Code.** | Plan roles, reviews and ceremonies adjusted (Plan §2–§3). Design deliverables (doc 04) are produced by the engineer with Claude Code unless a designer joins. |
| D-12 | **Environments for now: local + UAT. Production servers come at a later stage.** The UAT server's address is supplied through the environment variable **`UAT_SERVER_IP`** (never hard-coded). Only the GitHub and Expo (`bmachumu`) accounts are needed now. **Testing is on Android only** until production; iOS is verified in Plan 5.1a. Apple, Google Play, Sentry, PostHog and email accounts are created when production (or a phase that needs them) arrives. The BRS is **signed off**. | "Staging" is renamed **UAT** in all documents. TRD §16; Plan Phases 0, 2, 3, 5. |
| D-13 | **Signing up with Google needs no invite code** (owner, 2026-10-27). The same day: **production is on hold**; product keeps being built and tested on UAT until the owner says go. | BRS §6.2 (BR-AC-09…11), Plan §1.0a. A Google account is a way in around the invite code during the pilot; 18+, Terms and username still apply. |

## 3b. Stakeholder decisions (2026-10-31) — Kidili

| # | Decision | Effect on the documents |
|---|---|---|
| D-14 | **The app is renamed Kidili.** Only what users see changes; the app ID `tz.jamiiair.app`, the `jamiiair://` scheme, the repo and code names stay. | BRS §6.3, BR-BN-01; Design Brief §15; TRD ADR-013. |
| D-15 | **Navigation:** Home · Udaku · + · Chat · Profile; Home's top tabs Posts · Stories · The Ocean · Shops; Search and Activity in Home's header. | App Flow §16.1; Plan K1. |
| D-16 | **Shops take mobile money only** (M-Pesa, Mixx by Yas, Airtel Money). | BR-SH-08; TRD §19.4. |
| D-17 | **Only admin-approved sellers** list products; approval in the admin portal. | BR-SH-02/03; App Flow §16.9, §16.11. |
| D-18 | **Anyone can start an Udaku room**; only the host posts. | BR-UD-01…11. |
| D-19 | **Chat is one-to-one**, with message requests. | BR-CH-01…10; TRD §19.2. |
| D-20 | **Sellers are paid after delivery.** | BR-SH-12; TRD §19.4. |
| D-21 | **Payment provider: pending** (it costs money). Shops are built up to "awaiting payment" without it. | Plan K6d blocked; [08](08-release-readiness-tracker.md) C5, D6. |
| D-22 | **No commission on sales for now** (2026-11-01); decided later. The same day the owner accepted the proposed answers to the other open questions Q-K1…Q-K8 ([tracker](backlog/kidili.md#open-questions-for-the-owner-k0b)). | BRS §6.3 and §8.10–§8.14; TRD §19.4; Schema §20; [08](08-release-readiness-tracker.md) C7. |

## 3c. Stakeholder decisions (2026-11-20) — paying in Shops

| # | Decision | Effect on the documents |
|---|---|---|
| D-23 | **Buyers pay straight into the seller's Lipa merchant account**; Kidili holds no money and makes no payouts. Replaces D-20. | [11](11-payment-design.md) §2, §10; payouts and the ledger dropped from Schema §20's draft; the buyer-protection trade confirmed by the owner 2026-11-20 ([tracker](backlog/k6-payments-delivery.md) P0.1); BRS BR-SH-12/13/14 rewritten in P0.5. |
| D-24 | **Payments through the Jamii billing gateway** (the one the ordering platform uses): **push payment** and **Visa / Mastercard** for now. Answers D-21; widens D-16 beyond the three mobile-money networks. | [10](10-payment-integration.md); K6d no longer blocked; [08](08-release-readiness-tracker.md) C5 and D6 answered. |
| D-25 | **For now Kidili uses the ordering platform's production gateway credentials** (bills, callback, card). Owner, 2026-12-02. Kidili's own set stays a gate before production. | [13](13-payment-review.md) §4.2; [10](10-payment-integration.md) §1; [12](12-payment-security.md) §6.1 |

## 4. Review of the source guidelines

Both source documents agree on the baseline used throughout: **modular monolith, PostgreSQL as source of truth, direct-to-storage uploads, cursor-paginated chronological feed, Redis only when needed, no premature microservices.**

### 4.1 Conflicts between the two guidelines — resolved

| # | Spec says | Guidelines say | Resolution |
|---|---|---|---|
| C-1 | React Native **or Flutter** | React Native + Expo | **React Native + Expo** (D-2). |
| C-2 | Raw SQL schema | Prisma | **Both**: Prisma for schema/migrations/simple CRUD, raw SQL + stored procedures for activities (D-3). |
| C-3 | No version prefix | `/api/v1/...` | **`/api/v1/...`** — mobile clients can't be force-updated. |
| C-4 | JSON `snake_case` | JSON `camelCase` | **camelCase in JSON**, snake_case in the database. |
| C-5 | Redis optional at 10 users | BullMQ + Redis | Redis + BullMQ introduced with the media worker (Plan task **2.7**), when image processing needs a queue. |

### 4.2 Gaps in the Spec's data model — fixed in doc 05

| # | Gap | Fix |
|---|---|---|
| G-1 | Object key needs a post ID **before** the post exists. | `media_assets` table: one row per upload, created with the upload URL. Keys `users/{userId}/media/{assetId}/{variant}`. |
| G-2 | `post_media` mixes post↔image link with image sizes. | Split into `post_media` (ordered link) and `media_variants` (sizes) — carousel- and video-ready. |
| G-3 | No admin model or account status. | Separate `admin_users` (D-5); `users.status` (ACTIVE / SUSPENDED / PENDING_DELETION). |
| G-4 | Case-sensitive unique username. | `CITEXT` for username and email. |
| G-5 | No push-token table. | `device_push_tokens`. |
| G-6 | No audit trail for admin actions. | `moderation_actions`, written by every admin stored procedure. |
| G-7 | Like/unlike/like spams notifications. | Partial unique indexes for LIKE and FOLLOW notifications. |
| G-8 | Feed ignores blocks and the viewer's own posts. | Handled in `fn_get_home_feed`. |
| G-9 | Refresh tokens have no rotation/reuse detection. | `family_id` + rotation in `fn_rotate_refresh_token`. |
| G-10 | No counters. | Denormalised counters maintained inside the stored procedures; nightly reconciliation. |
| G-11 | Uploaded photos keep EXIF metadata (incl. **GPS location**). | Media worker strips all metadata. |

### 4.3 Issues in the existing `backend/` scaffold — fixed in Plan task 2.1 ✅

| # | Finding |
|---|---|
| S-1 | `package.json` name is `tan-connect`; `@nestjs/observe` configured with placeholder keys `YOUR_APP_KEY`. |
| S-2 | `UserController.saveUser` does `console.log(user)` on the request body — would log **plaintext passwords** once registration exists. |
| S-3 | Untyped `{}` request bodies, no validation. |
| S-4 | `dist/` and `tsbuildinfo` in the working tree; repo on `master` with no commits while the main branch is `main`. |

## 5. Still open

No open questions. All were answered on 2026-10-10:

| # | Question | Answer |
|---|---|---|
| Q-2 | Target market and languages? | Tanzania + Kenya; English + Swahili — **D-7** |
| Q-3 | Pilot registration: open or invite-only? | Invite-code only — **D-8** |
| Q-4 | Hosting provider? | Our own servers in a Tanzanian data centre, Docker Compose, MinIO, no Cloudflare for now — **D-9**, **D-10** |
| Q-7 | Team size? | 1 engineer + Claude Code — **D-11** |
