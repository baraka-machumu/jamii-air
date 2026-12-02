# Jamii Air — Technical Requirements Document (TRD)

| | |
|---|---|
| **Document** | 02 — Technical Requirements Document |
| **Version** | 1.26 (2026-12-02: §19.4 receipts as PDFs behind a signed 10-minute link, the seller's sales summary, a seller hears a new order; K6 P8) · 1.25 (2026-12-01: AP-09 a super-admin sets passwords, local and UAT only; §5.2 its two routes; I.11) · 1.24 (2026-11-20: §19.4 rewritten for payments straight to the seller's Lipa account through the Jamii billing gateway and delivery tracking, D-23, D-24; §19.2 the order, payment and delivery events; §19.1 Shops row) · 1.23 (2026-11-20: AP-04 and §8.2 `ADMIN_TOTP_REQUIRED` switches the admin code off on local and UAT, never in production; I.9) · 1.22 (2026-11-18: I.7 a chat photo keeps `body` as its caption on `POST /chats/messages` in §5.1) · 1.21 (2026-11-18: Kidili K6a.2 — `POST /sellers/merchant-check` and the merchant token on `/sellers/applications` in §5.1, the Lipa account on the portal's application, the Lipa merchant login in §19.5) · 1.20 (2026-11-18: Kidili K6b catalogue — `/products`, `/me/products`, `/shops` in §5.1, the portal's products in §5.2, product reports; upload purpose `PRODUCT`) · 1.19 (2026-11-04: Kidili K6a sellers — `/sellers/applications`, `/me/seller` in §5.1, the portal's seller applications in §5.2, how the NIDA number is sealed in §19.5) · 1.18 (2026-11-04: Kidili K4.3 Udaku rooms — `/rooms` and `/room-posts` in §5.1, the portal's rooms in §5.2, room pushes, the `/r/:id` link, the verified mark on profiles) · 1.17 (2026-11-04: Kidili K5.1 + K5.3 Chat — `/chats` routes in §5.1, the live gateway as built in §19.2, chat pushes, private chat photos; ADR-014 accepted) · 1.16 (2026-11-03: Kidili K3.3 Stories in §5.1 — `/stories`, `/users/:id/stories`, views, likes, viewers, delete; upload purpose `STORY`; `POST /admin/stories/:id/remove`; story reports) · 1.15 (2026-11-03: Kidili K2.5 — `viewCount` on `GET /admin/posts/:id`) · 1.14 (2026-11-01: Kidili K2.2 The Ocean in §5.1 — `GET /ocean`, `POST /posts/:id/view`; ADR-016 accepted) · 1.13 (2026-11-01: Kidili K1.5 saved posts in §5.1 — `/posts/:id/save`, `/me/saved`, `savedByMe`) · 1.12 (2026-11-01: §19.4 payout hold 3 days, no commission for now — D-22) · 1.11 (2026-10-31, BRS §6.3 Kidili: technical direction in §19 — real-time chat, stories expiry, the Ocean feed, payments and payouts, seller identity data, ADR-013…016) · 1.10 (increment A 2026-10-27, BRS §6.2: private accounts in §5.1 — follow requests, remove follower, `isPrivate`) · 1.9 (Plan 5.4 security review, [09](09-security-review.md): SE-07 at any depth and inside strings, SE-09 enforced in CI, new SE-11 trusted proxy) · 1.8 (R1 scope change 2026-10-16, BRS §6.1: video posts §9.1, carousels, replies and hashtags in §5.1, MD-01 per kind, FD-05 now server-side) · 1.7 (Phase 3: mobile stack as built, §3: Expo Router, on-device storage, native photo upload, animations with React Native `Animated`, clipboard, push registration; Phase 2: admin sign-in §8.2 and API review endpoints, see [07](07-api-review.md)) |
| **Status** | **Approved** — 2026-10-11 |
| **Date** | 2026-10-10 |
| **Scope** | Release 1 (MVP) in detail; R1.1–R4 as forward-compatibility requirements |
| **Related** | [01 BRS](01-business-requirements-specification.md) · [05 Schema](05-backend-schema-document.md) · [06 Plan](06-implementation-plan.md) |

---

## 1. Guiding principle

> **Keep the architecture simple, but never make the data flow, media flow, or API contracts fundamentally hard to scale.**

Every requirement below is either (a) needed for R1, or (b) a cheap decision now that avoids an expensive rewrite later. Anything else is deferred. AI/ML is out of scope for the MVP (D-4).

## 2. System architecture

### 2.1 Context

```mermaid
flowchart TB
    subgraph Clients
        APP[Jamii Air mobile app<br/>React Native + Expo]
        ADM[Admin portal<br/>React web app<br/>admin.domain]
    end
    subgraph Edge["Edge — nginx on our servers (Tanzania)"]
        NGX[nginx<br/>TLS, reverse proxy]
        CDN[Media cache<br/>variant images only]
        ZT[IP allowlist<br/>admin portal + admin API]
    end
    subgraph Backend["Backend (single deployable, modular monolith)"]
        API[NestJS API<br/>/api/v1 + /api/v1/admin]
        WRK[Worker process<br/>same codebase, BullMQ]
    end
    PG[(PostgreSQL<br/>tables + stored procedures)]
    RD[(Redis<br/>queues, rate limits)]
    OBJ[(MinIO<br/>S3-compatible, self-hosted)]
    PUSH[Expo Push Service → FCM / APNs]
    MAIL[Transactional email]

    APP -- HTTPS JSON --> NGX --> API
    APP -- presigned PUT --> NGX
    NGX --> OBJ
    APP -- GET images --> CDN --> OBJ
    ADM --> ZT --> API
    ADM -- GET images --> CDN
    API -- "CALL / SELECT fn_*()" --> PG
    API --> RD
    API -- presign / HEAD --> OBJ
    RD --> WRK
    WRK --> PG
    WRK --> OBJ
    WRK --> PUSH
    WRK --> MAIL
```

All components run as one **Docker Compose** stack per environment on our own servers in a Tanzanian data centre (decision D-9). In this document, **"CDN" means the nginx media cache** in front of MinIO; a third-party CDN can be put in front of it later without code changes.

### 2.2 Key architectural rules

| ID | Rule |
|---|---|
| AR-01 | One backend codebase, deployed as two process types: `api` (HTTP) and `worker` (queue consumers). Same image, different entrypoint. |
| AR-02 | Modules communicate through exported service interfaces, never by reaching into another module's repository directly. |
| AR-03 | PostgreSQL is the only source of truth. Redis holds only reconstructable data (queues, rate-limit counters, caches). |
| AR-04 | Media bytes never pass through the API: upload = presigned PUT direct to storage; download = CDN (nginx media cache). |
| AR-05 | Anything the user doesn't need to wait for (image processing, push, email, cleanup) runs in the worker. |
| AR-06 | All list endpoints are cursor-paginated from day one. |
| AR-07 | The client is never trusted: every authorization decision is made on the server (NestJS guards + checks inside stored procedures). |
| AR-08 | **All data-changing activities and all complex reads are PostgreSQL stored procedures** (D-3, §6). Prisma owns schema, migrations and simple reads. |
| AR-09 | The admin portal is a separate web app with separate admin accounts; it shares the API process but uses its own route prefix, auth and guards (§8). |

## 3. Technology stack

| Layer | Choice | Notes |
|---|---|---|
| Mobile framework | **React Native + Expo** (current SDK), **TypeScript** strict | EAS Build for binaries; EAS Update for OTA JS updates. |
| Navigation | Expo Router (file-based routes, built on React Navigation: native stack + bottom tabs) | Chosen in Phase 3: Expo's default for SDK 57; gives deep links and typed routes ([Phase 3 decisions](backlog/phase-3-mobile.md#decisions-taken-during-phase-3)) |
| Server state | TanStack Query | Caching, dedupe, infinite queries, optimistic updates. |
| Client state | Zustand (auth session, preferences, recent searches, the post being made, follow choices) | No server data in Zustand. Saved on the phone with AsyncStorage (`@react-native-async-storage/async-storage`, zustand `persist`): preferences, recent searches, the unfinished post. |
| Lists | `@shopify/flash-list` | Feed, profile grids, comment lists. Short people lists (search, followers) use `FlatList`. |
| Images | `expo-image` | Disk + memory cache, blurhash placeholders. |
| Animation / gestures | React Native `Animated` (native driver) and `PanResponder` | Double-tap heart and like bounce (Plan 3.9) run on the UI thread through the native driver and fade only under "Reduce motion"; the crop screen drags with `PanResponder`. Reanimated / Gesture Handler wait until a gesture needs them (pinch zoom): they add a native build, and the motion so far is transforms and opacity only ([Phase 3 decisions](backlog/phase-3-mobile.md#decisions-taken-during-phase-3)). |
| Clipboard | `expo-clipboard` | Copy link (Plan 3.9). |
| Secure storage | `expo-secure-store` | Refresh token. |
| Media capture & upload | `expo-image-picker` (system photo picker, camera), `expo-image-manipulator`, `expo-file-system` | Upright JPEG ≤ 2048 px (HEIC and EXIF rotation handled), cropped on the phone; the file is PUT to the presigned URL natively from disk (`File.upload`, with progress), never as a JavaScript Blob. |
| Push | `expo-notifications` | Expo push token registered per installation (`PUT /me/devices/:installationId`) after the user taps Turn on; Android channel `default`; foreground pushes show an in-app toast, taps open the target (Plan 3.10). |
| i18n | `i18next` + `expo-localization` | `en`, `sw`. |
| **Admin portal** | **React + Vite + TypeScript**, React Router, TanStack Query + TanStack Table, Tailwind CSS + shadcn/ui, react-hook-form + zod | Static build served by nginx on our servers; English only. |
| Backend framework | **NestJS 12**, Node.js 24 LTS, TypeScript, ESM | Existing scaffold in `backend/`. |
| ORM / migrations | **Prisma** (schema, migrations, simple reads) | **TypedSQL** (`prisma/sql/*.sql` + `$queryRawTyped`) for typed calls to stored procedures. |
| Business logic in DB | **PostgreSQL stored procedures** — PL/pgSQL / SQL functions: `fn_*` (activities), `fn_admin_*`, `fn_maint_*` (batch maintenance) | §6. |
| Database | **PostgreSQL 18+** | Native `uuidv7()` for DB-generated IDs (rows are inserted by stored procedures). Extensions: `citext`, `pg_trgm`. |
| Queue | **BullMQ** on **Redis 7** | Introduced with the media worker (Plan task 2.7). |
| Validation | `class-validator` + `class-transformer`, global `ValidationPipe` (whitelist, forbidNonWhitelisted) | Input shape validated in Nest; business rules validated in the stored procedure. |
| API docs | `@nestjs/swagger` → OpenAPI 3.1 | Mobile and admin generate types with `openapi-typescript`. |
| Auth | `@nestjs/jwt`, opaque refresh tokens, `argon2` (Argon2id), `otplib` (admin TOTP) | Hashing happens in Node; stored procedures receive hashes only. |
| Rate limiting | `@nestjs/throttler` (in-memory → Redis storage from Plan task 2.7) | |
| Image processing | `sharp` | WebP output, EXIF strip, blurhash. |
| Object storage SDK | `@aws-sdk/client-s3` + `s3-request-presigner` | MinIO (self-hosted); any S3-compatible store works unchanged. |
| Logging | `pino` via `nestjs-pino` (JSON) | Secret redaction. |
| Errors / APM | Sentry (API, worker, mobile, admin) | |
| Product analytics | PostHog | KPI events only (§12). |
| Testing | Vitest, Supertest, Testcontainers (Postgres/Redis), Maestro (mobile E2E), Playwright (admin E2E), k6 (load) | |
| CI/CD | GitHub Actions | |
| Local dev | Docker Compose: Postgres, Redis, MinIO, Mailpit | |

## 4. Repository structure

```text
jamii-air/
├── backend/                 # NestJS API + worker + Prisma + stored procedures
│   └── docker-compose.yml   # local stack: Postgres, Redis, MinIO, Mailpit
├── mobile/                  # Expo React Native app (Plan Phase 3)
├── admin/                   # Admin portal web app (Plan Phase 4)
├── docs/                    # These documents
└── .github/workflows/
```

### 4.1 Backend layout

```text
backend/
├── prisma/
│   ├── schema.prisma
│   ├── migrations/                 # generated + hand-written SQL (tables, functions)
│   ├── functions/                  # SOURCE OF TRUTH for stored procedures, one file each
│   │   ├── auth/      fn_register_user.sql, fn_rotate_refresh_token.sql, …
│   │   ├── social/    fn_follow_user.sql, fn_block_user.sql, …
│   │   ├── posts/     fn_create_post.sql, fn_get_home_feed.sql, …
│   │   ├── engagement/ fn_like_post.sql, fn_add_comment.sql, …
│   │   ├── notifications/ …
│   │   ├── moderation/ …   admin/ …   maintenance/ fn_maint_purge_deleted_accounts.sql, …
│   │   └── _common/   fn_raise.sql, fn_assert_can_interact.sql, …
│   ├── sql/                        # TypedSQL call files: SELECT … FROM fn_x($1,$2)
│   └── seed.ts
└── src/
    ├── main.ts / worker.ts / app.module.ts
    ├── common/          # guards, filters (incl. DB error → API error), pagination, decorators
    ├── config/
    ├── infrastructure/  # prisma/, db-procedures/ (typed wrappers), storage/, queue/, push/, mail/
    ├── modules/         # auth, users, follows, media, posts, feed, likes, comments,
    │                    # notifications, safety, invites
    ├── admin/           # admin-auth, admin-reports, admin-users, admin-content,
    │                    # admin-invites, admin-dashboard, admin-audit (separate guards)
    └── workers/         # media.processor, notification.processor, maintenance.processor
```

### 4.2 Mobile layout

```text
mobile/src/
├── app/  navigation/  components/  api/  store/  i18n/  theme/  utils/
└── features/ auth/ profile/ feed/ posts/ comments/ notifications/ search/ follows/ media/ settings/
```

### 4.3 Admin portal layout

```text
admin/src/
├── app/ (router, providers, auth guard)
├── api/ (generated types, fetch client with cookie refresh)
├── features/ dashboard/ reports/ users/ content/ invites/ audit-log/ admins/
├── components/ (table, filters, detail panels, confirm-with-note dialog)
└── lib/
```

## 5. API standards

| ID | Requirement |
|---|---|
| API-01 | Base path `/api/v1` (mobile) and `/api/v1/admin` (portal). Breaking changes require `/api/v2`. |
| API-02 | JSON, `camelCase` fields, ISO-8601 UTC timestamps, UUID string IDs. |
| API-03 | Mobile auth: `Authorization: Bearer <accessToken>`. Admin auth: §8.2. |
| API-04 | Lists: `?limit=` (default 20, max 50) and `?cursor=`; response `{ "items": [...], "nextCursor": "..." \| null }`. Cursors are opaque base64url. Admin tables may also use `?page=` for small, bounded result sets. |
| API-05 | Error envelope: `{ "error": { "code": "POST_NOT_FOUND", "message": "…", "details": {…} }, "requestId": "…" }`. Codes raised inside stored procedures pass through unchanged (§6.4). Every code is published in the OpenAPI spec (schema `ApiErrorBody`, list `ERROR_CODES` in `backend/src/common/errors/error-codes.ts`); the apps translate `code`, never show `message`. |
| API-06 | Every response carries `X-Request-Id`. |
| API-07 | Mobile sends `X-App-Version` and `X-Platform`; server can return `426 APP_VERSION_UNSUPPORTED` (`details.minVersion`) when the version is below `MIN_APP_VERSION`. |
| API-08 | `POST /posts` and `POST /posts/:id/comments` accept `Idempotency-Key`; duplicates within 24 h return the original result. |
| API-09 | Responses are screen-shaped: explicit columns only, no internal fields (password hashes, object keys, other users' emails or dates of birth). |
| API-10 | Media URLs are full CDN URLs built server-side from object keys. |

### 5.1 Mobile endpoint catalogue (R1)

🔓 public · 🔒 user. "SP" = stored procedure that implements it (Schema §7).

| Method | Path | Auth | Purpose | SP | Rate limit |
|---|---|---|---|---|---|
| POST | `/auth/register` | 🔓 | Create account (email, username, password, dateOfBirth, inviteCode, acceptTerms) | `fn_register_user` | 5 / h / IP |
| POST | `/auth/login` | 🔓 | Email-or-username + password → tokens | `fn_get_login_candidate`, `fn_create_session` | 10 / 15 min |
| POST | `/auth/refresh` | 🔓 | Rotate refresh token | `fn_rotate_refresh_token` | 60 / h |
| POST | `/auth/logout` | 🔒 | Revoke session (+ device token) | `fn_revoke_session` | — |
| POST | `/auth/password/forgot` | 🔓 | Send reset code (S) | `fn_create_password_reset` | 3 / h / email |
| POST | `/auth/password/reset` | 🔓 | Reset with code (S) | `fn_reset_password` | 5 / h / IP |
| POST | `/auth/password/change` | 🔒 | Change password; signs out other devices (S) | `fn_change_password` | 5 / h |
| GET | `/me` | 🔒 | Current user | Prisma read | — |
| PATCH | `/me` | 🔒 | Update displayName, bio, username, avatarMediaId, locale, **isPrivate** (going public accepts every pending request, BR-PR-06) | `fn_update_profile` | 20 / h |
| DELETE | `/me` | 🔒 | Request account deletion (password confirm) | `fn_request_account_deletion` | 3 / day |
| GET | `/users/search?q=` | 🔒 | Search users | `fn_search_users` | 60 / min |
| GET | `/users/:username` | 🔒 | Profile + `isFollowing`, `isBlocked`, `isPrivate`, `canSeeContent`, `followRequested` (BR-PR-08) | `fn_get_profile` | — |
| GET | `/users/:username/posts` | 🔒 | Profile grid | `fn_get_profile_posts` | — |
| GET | `/users/:username/followers` · `/following` | 🔒 | Lists (S) | `fn_get_followers` · `fn_get_following` | — |
| PUT / DELETE | `/users/:id/follow` | 🔒 | Follow / unfollow (idempotent); a private account is asked (`requested: true`), and DELETE cancels a request | `fn_follow_user` · `fn_unfollow_user` | 200 / day |
| GET | `/me/follow-requests` | 🔒 | People asking to follow you, newest first (BR-PR-07) | `fn_get_follow_requests` | — |
| POST | `/me/follow-requests/:userId/accept` | 🔒 | Accept (idempotent; the requester is pushed FOLLOW_ACCEPTED) | `fn_accept_follow_request` | 200 / day |
| DELETE | `/me/follow-requests/:userId` | 🔒 | Decline, 204 (idempotent; nobody is told) | `fn_decline_follow_request` | 200 / day |
| DELETE | `/me/followers/:userId` | 🔒 | Remove a follower (idempotent; not told, BR-PR-09) | `fn_remove_follower` | 200 / day |
| PUT / DELETE | `/users/:id/block` | 🔒 | Block / unblock | `fn_block_user` · `fn_unblock_user` | 50 / day |
| GET | `/me/blocks` | 🔒 | Blocked users | `fn_get_blocked_users` | — |
| POST | `/media/uploads` | 🔒 | Upload intent → `{ mediaId, uploadUrl, headers, expiresAt }`; `kind` IMAGE or VIDEO | `fn_create_upload_intent` | 150 / h (one per file: a 10-photo carousel is 10) |
| GET | `/media/:id` | 🔒 | Asset status (owner) | Prisma read | — |
| POST | `/posts` | 🔒 | Create post `{ mediaIds, caption }`: 1–10 photos in order, or one video, never mixed (BR-CT-09/10) | `fn_create_post` | 30 / h |
| GET | `/posts/:id` | 🔒 | Post detail | `fn_get_post` | — |
| PATCH | `/posts/:id` | 🔒 | Edit caption (C) | `fn_update_post_caption` | 30 / h |
| DELETE | `/posts/:id` | 🔒 | Delete own post | `fn_delete_post` | 60 / h |
| GET | `/feed` | 🔒 | Home feed (includes your own PROCESSING posts, FD-05) | `fn_get_home_feed` | 120 / min |
| GET | `/ocean` | 🔒 | The Ocean: every video you may see (public accounts, people you follow, your own), newest first; `Post` plus `viewCount` and `followingAuthor` (BR-OC-01) | `fn_get_ocean_feed` | 120 / min |
| GET | `/tags/:tag/posts` | 🔒 | One hashtag's posts as grid tiles, newest first, `{ tag, postCount, items, nextCursor }` (BR-FD-11) | `fn_get_hashtag_posts` | 120 / min |
| PUT / DELETE | `/posts/:id/like` | 🔒 | Like / unlike | `fn_like_post` · `fn_unlike_post` | 600 / h |
| PUT / DELETE | `/posts/:id/save` | 🔒 | Save / unsave `{ saved }`; private, no count (BR-FD-13). Every post carries `savedByMe` | `fn_save_post` · `fn_unsave_post` | 600 / h |
| POST | `/posts/:id/view` | 🔒 | You watched a video: `{ viewCount, counted }`, 200, idempotent; once per person, never the author, a photo post is never counted (BR-OC-04) | `fn_record_post_view` | 1200 / h |
| GET | `/me/saved` | 🔒 | Your Saved posts as grid tiles, most recently saved first; only those you can still see | `fn_get_saved_posts` | — |
| POST | `/stories` | 🔒 | Post a story `{ mediaId, text? }` from an upload with purpose `STORY` (one photo, or one video ≤ 60 s); `PROCESSING` until its media is ready, then live for 24 h (BR-ST-01/02). `Idempotency-Key` as posts | `fn_create_story` | 30 / h |
| GET | `/stories` | 🔒 | The Stories tab: you first (with `processing`), then people you follow with a live story, unseen first (BR-ST-04); the app rings avatars from it | `fn_get_story_tray` | 120 / min |
| GET | `/users/:id/stories` | 🔒 | One person's live stories, oldest first; empty when there are none you may see (BR-ST-03/05). `viewCount`, `likeCount` on your own only | `fn_get_user_stories` | 240 / min |
| POST | `/stories/:id/view` | 🔒 | You saw it `{ viewCount, counted }`; once per person, never the author | `fn_view_story` | 1200 / h |
| PUT / DELETE | `/stories/:id/like` | 🔒 | Like / unlike `{ liked, likeCount }`; only the author sees it, no push (BR-ST-07) | `fn_set_story_like` | 600 / h |
| GET | `/stories/:id/viewers` | 🔒 | Who saw your story, latest first, with `liked` (author only, else 404; BR-ST-06) | `fn_get_story_viewers` | — |
| DELETE | `/stories/:id` | 🔒 | Delete your story at once (idempotent) | `fn_delete_story` | 60 / h |
| GET | `/posts/:id/comments` | 🔒 | Top-level comments, each with `replyCount` | `fn_get_post_comments` | — |
| POST | `/posts/:id/comments` | 🔒 | Add comment, or a reply with `parentId` (one level, BR-FD-08/09) | `fn_add_comment` | 60 / h |
| GET | `/comments/:id/replies` | 🔒 | The thread under a comment, **oldest first**, paged forwards | `fn_get_comment_replies` | — |
| DELETE | `/comments/:id` | 🔒 | Delete (author or post owner); a top-level comment takes its thread | `fn_delete_comment` | 60 / h |
| GET | `/notifications` | 🔒 | Activity list | `fn_get_notifications` | — |
| GET | `/notifications/unread-count` | 🔒 | Badge | `fn_get_unread_count` | 120 / min |
| POST | `/notifications/read` | 🔒 | Mark read `{ ids?, all? }` | `fn_mark_notifications_read` | — |
| PUT / DELETE | `/me/devices/:installationId` | 🔒 | Register / remove push token | `fn_upsert_device_token` · `fn_remove_device_token` | 20 / h |
| POST | `/chats/messages` | 🔒 | Send `{ recipientId, clientId, kind, body?, mediaId?, postId?, storyId? }` — TEXT, PHOTO (upload purpose `MESSAGE`; `body` is its optional caption), POST (BR-CH-06; `body` not kept), STORY_REPLY (BR-ST-07). The first message starts the chat, or a **request** (BR-CH-04: one message until accepted, else 403 `MESSAGE_REQUEST_PENDING`). A resend with the same `clientId` returns the first (BR-CH-10). Publishes `message.new`; queues the push | `fn_send_message` | 600 / h |
| GET | `/chats?filter=` | 🔒 | Your chats, latest first: `ALL` · `UNREAD` · `REQUESTS` (BR-CH-05); the other side's read / delivered marks only once they accepted | `fn_get_conversations` | 120 / min |
| GET | `/chats/counts` | 🔒 | `{ unreadChats, requests }` for the Chat tab badge | `fn_get_chat_counts` | 120 / min |
| GET | `/chats/with/:userId` · `/chats/:id` | 🔒 | A chat's head (`conversationId` null before the first message; `canSend`, `blocked`, both sides' state) | `fn_get_conversation_with` | — |
| GET | `/chats/:id/messages` | 🔒 | Newest first; a photo as a **presigned** link valid 15 min (private to the two people) | `fn_get_messages` | 240 / min |
| POST | `/chats/:id/read` | 🔒 | Read up to `{ upTo? }`; publishes `message.read` once you accepted | `fn_mark_conversation_read` | 1200 / h |
| POST | `/chats/:id/accept` · `/decline` | 🔒 | Answer a request; accept publishes `request.accepted` | `fn_answer_message_request` | — |
| PUT | `/chats/:id/mute` | 🔒 | `{ muted }`: no pushes | `fn_update_conversation` | — |
| DELETE | `/chats/:id` | 🔒 | Delete the chat for you (the other person keeps theirs) | `fn_update_conversation` | — |
| DELETE | `/messages/:id` | 🔒 | Delete your message for both (BR-CH-07); publishes `message.deleted` | `fn_delete_message` | 120 / h |
| POST | `/rooms` | 🔒 | Start an Udaku room `{ name, about?, topic, isListed?, avatarMediaId? }` (BR-UD-01; the photo an upload with purpose `AVATAR`); you are host and first member; at most 20 | `fn_create_room` | 10 / h |
| GET | `/rooms/mine` | 🔒 | Your rooms, latest post first, with the latest post's preview and unread (BR-UD-07) | `fn_get_my_rooms` | — |
| GET | `/rooms/discover?topic=&q=` | 🔒 | Rooms to join: listed, open, not yours, most members first (BR-UD-03/07); its own cursor (members, id) | `fn_get_rooms_to_join` | 120 / min |
| GET | `/rooms/counts` | 🔒 | `{ unreadRooms }` for the Udaku tab's dot | `fn_get_udaku_counts` | — |
| GET · PATCH · DELETE | `/rooms/:id` | 🔒 | A room's header and your place in it (`isHost`, `isMember`, `muted`, `unreadCount`, `closed`, `shareUrl` = `/r/:id`); the host edits (only the fields sent) or deletes it | `fn_get_room` · `fn_update_room` · `fn_delete_room` | PATCH 30 / h |
| PUT / DELETE | `/rooms/:id/join` | 🔒 | Join / leave (idempotent); the host cannot leave (422 `HOST_CANNOT_LEAVE`) | `fn_join_room` · `fn_leave_room` | 120 / h |
| PUT / DELETE | `/rooms/:id/mute` | 🔒 | Mute / unmute the room's pushes (members) | `fn_set_room_muted` | — |
| POST | `/rooms/:id/read` | 🔒 | Seen up to `{ upTo? }` (default the latest): unread and views follow (BR-UD-06/08) | `fn_mark_room_read` | — |
| GET | `/rooms/:id/posts` | 🔒 | Newest first, to anyone who may open the room; reactions (counts and yours), views, media, poll (results once you voted); the host also sees processing, failed and hidden posts with the reason | `fn_get_room_posts` | 240 / min |
| POST | `/rooms/:id/posts` | 🔒 | The host posts `{ kind, body?, mediaIds?, pollOptions? }`: TEXT, PHOTO (1–10, purpose `ROOM_POST`), VIDEO (one), POLL (2–4 options). `Idempotency-Key`. Text and polls publish at once and queue the members' push; media posts when the worker is done | `fn_create_room_post` | 60 / h |
| GET | `/rooms/:id/members?banned=` | 🔒 | The host's members list, or the people they banned | `fn_get_room_members` | — |
| POST | `/rooms/:id/members/:userId/remove` · `/ban` · `/unban` | 🔒 | The host removes (may rejoin), bans (the room is gone for them) or lifts a ban (BR-UD-10) | `fn_set_room_member` | — |
| DELETE | `/room-posts/:id` | 🔒 | The host deletes a post | `fn_delete_room_post` | — |
| PUT / DELETE | `/room-posts/:id/reaction` | 🔒 | `{ reaction }`: one of LOVE, FIRE, LAUGH, WOW, SAD, CLAP, changeable; DELETE removes it (members; BR-UD-04) | `fn_set_room_reaction` | 600 / h |
| POST | `/room-posts/:id/vote` | 🔒 | `{ optionId }` once, final (409 `ALREADY_VOTED`); returns the results (BR-UD-05) | `fn_vote_room_poll` | 300 / h |
| POST | `/sellers/merchant-check` | 🔒 | Apply to sell, step one (K6a.2) `{ lipaCode, passphrase }`: the API signs in to Lipa (§19.5) and answers `MerchantCheck` — a `merchantToken` (30 minutes, this user only), the Lipa code and display name, the name, the NIDA number's last four digits, a region and a payout network and number to start from. 422 `MERCHANT_LOGIN_FAILED` (Lipa said no), 503 `MERCHANT_UNAVAILABLE` (no answer), 409 `MERCHANT_IN_USE` (someone else's shop or waiting application), `ALREADY_SELLER`, `APPLICATION_PENDING`; 429 after five refused sign-ins to one code in an hour | `fn_check_seller_merchant` | 30 / h |
| POST | `/sellers/applications` | 🔒 | Apply to sell `{ merchantToken, shopName, category, about?, region, payoutNetwork, payoutMsisdn, legalName?, nidaNumber?, idMediaId, rulesAccepted }` (BR-SH-02): the name and NIDA number are the Lipa account's when it has them (what is sent instead is ignored), otherwise required; the NIDA number (20 digits) is sealed before it is stored; the ID photo is an upload with purpose `SELLER_ID`; the Lipa code, display name and TIN are stored. One pending at a time (409 `APPLICATION_PENDING`); 422 `MERCHANT_CHECK_EXPIRED` (sign in to Lipa again); 409 `MERCHANT_IN_USE` | `fn_submit_seller_application` | 5 / day |
| GET · PATCH | `/me/seller` | 🔒 | Where you stand: your shop if approved (delivery fee, pick-up, suspended and why) and your latest application (state, a rejection's reason) · an approved seller sets `{ deliveryFeeTzs?, offersPickup? }` (Q-K5) | `fn_get_my_seller` · `fn_update_seller_settings` | — |
| POST | `/products` | 🔒 | An approved seller lists a product `{ name, category, description?, priceTzs, pickupAllowed, mediaIds, options }` (BR-SH-04): 2–80 characters, a shop category, 100–100,000,000 whole shillings, 1–10 uploads with purpose `PRODUCT` (photos only), and 1–20 options `{ id?, label, stock }` (one with `label: null` = no choices). `Idempotency-Key` as `/posts`. On sale at once; Shops lists it once a photo is processed. 403 `NOT_A_SELLER` · `SELLER_SUSPENDED`; 400 `PRODUCT_INVALID` · `PRODUCT_OPTIONS_INVALID` | `fn_create_product` | 60 / h |
| GET · PUT · DELETE | `/products/:id` | 🔒 | A product on sale (photos, price, options with stock, the shop with its delivery fee, pick-up) or your own; 404 `PRODUCT_NOT_FOUND` otherwise (BR-SH-05) · the seller sends the whole product again: photos left out are deleted, options keep their ids · delete (kept for orders; photos deleted, 204) | `fn_get_product` · `fn_update_product` · `fn_delete_product` | PUT 120 / h |
| POST | `/products/:id/pause` · `/resume` | 🔒 | The seller takes a product off sale for now, or back on | `fn_set_product_paused` | — |
| GET | `/me/products` | 🔒 | My shop → Products: yours, newest first, with state (and why Kidili hid one), cover, photos still processing, stock | `fn_get_my_products` | — |
| GET | `/shops/products?sellerId=&category=&q=` | 🔒 | Shops (BR-SH-01): products on sale, newest first; one seller (their Shop tab), a category, or text in the product's or shop's name. Never a paused or hidden product, a suspended shop's, or across a block | `fn_get_shop_products` | — |
| GET | `/shops/:sellerId` | 🔒 | A seller's shop card (name, category, region, delivery fee, pick-up, products on sale); 404 `SHOP_NOT_FOUND` for a non-seller, a suspended shop or a block (your own always) | `fn_get_shop` | — |
| POST | `/reports` | 🔒 | Report user/post/comment/story/message/room/room post/product (a story while it is live, BR-ST-08; a message sent to you, BR-CH-08; a room you may open or a published post in one, BR-UD-09; a product on sale, BR-SH-15) | `fn_submit_report` | 20 / day |
| GET | `/health/live`, `/health/ready` | 🔓 | Liveness / readiness | — | — |

Follow/like/save/block use **PUT/DELETE** (idempotent) so retries on flaky networks are safe. A video view is a POST that is just as safe to repeat: only the first one per person counts.

### 5.2 Admin endpoint catalogue (R1)

🛡 = admin session (any role) · 👑 = `SUPER_ADMIN` only. All admin mutations require a `note` and write `moderation_actions` / `admin_audit_log` inside the stored procedure.

| Method | Path | Auth | Purpose | SP |
|---|---|---|---|---|
| POST | `/admin/auth/login` | 🔓 | Email + password → `{ totpRequired, enrollmentRequired, challengeToken }` | `fn_admin_get_login_candidate` |
| POST | `/admin/auth/totp/enroll` · `/totp/verify` | challenge | Enroll / verify TOTP → session cookie + access token | `fn_admin_enable_totp`, `fn_admin_create_session` |
| POST | `/admin/auth/refresh` | cookie | Rotate admin session | `fn_admin_rotate_session` |
| POST | `/admin/auth/logout` | 🛡 | End session | `fn_admin_revoke_session` |
| POST | `/admin/auth/password` | 🛡 | Change own password (ends every session) | `fn_admin_change_password` |
| GET | `/admin/dashboard` | 🛡 | KPIs (BR-DI-01) + open report count | `fn_admin_dashboard` |
| GET | `/admin/reports?status=&type=&cursor=` | 🛡 | Moderation queue | `fn_admin_list_reports` |
| GET | `/admin/reports/:id` | 🛡 | Report + target preview + prior reports | `fn_admin_get_report` |
| PATCH | `/admin/reports/:id` | 🛡 | REVIEWING / RESOLVED / DISMISSED + note | `fn_admin_update_report` |
| GET | `/admin/users?q=&status=` · `/admin/users/:id` | 🛡 | Search users · user detail (posts, reports, actions) | `fn_admin_search_users` · `fn_admin_get_user` |
| POST | `/admin/users/:id/suspend` · `/reinstate` | 🛡 | Suspend / reinstate | `fn_admin_suspend_user` · `fn_admin_reinstate_user` |
| POST | `/admin/users/:id/revoke-sessions` | 🛡 | Sign a user out everywhere | `fn_admin_revoke_user_sessions` |
| POST | `/admin/users/:id/password` | 👑 | Set a user’s password `{ newPassword, note }` and sign them out everywhere → `{ revokedSessions }` (AP-09; `403 FORBIDDEN` unless `ADMIN_SET_PASSWORDS=true`) | `fn_admin_set_user_password` |
| GET | `/admin/posts/:id` | 🛡 | Post incl. hidden; `viewCount` (BR-OC-04, 0 for a photo post) | `fn_admin_get_post` |
| POST | `/admin/posts/:id/hide` · `/unhide` | 🛡 | Hide / restore | `fn_admin_set_post_hidden` |
| POST | `/admin/comments/:id/hide` · `/unhide` | 🛡 | Hide / restore | `fn_admin_set_comment_hidden` |
| POST | `/admin/messages/:id/remove` | 🛡 | Remove a reported message: deleted for both `{ note, reportId? }` (BR-CH-08). The report page shows it with the 10 messages before it, never the whole chat; a photo as a presigned link | `fn_admin_remove_message` |
| GET | `/admin/seller-applications?status=` · `/admin/seller-applications/:id` | 🛡 | Seller applications by state (pending oldest first) · one application: shop, payout number, the name on the ID, the NIDA number **masked** (last four), the applicant's account and earlier applications | `fn_admin_list_seller_applications` · `fn_admin_get_seller_application` |
| POST | `/admin/seller-applications/:id/id-photo` | 🛡 | Show ID photo: a 5-minute presigned link to the private variant; every look writes `SELLER_ID_VIEWED` to the audit log (NFR-11) | `fn_admin_get_seller_id_photo` |
| POST | `/admin/seller-applications/:id/approve` · `/reject` | 🛡 | Approve (the applicant becomes a seller) or reject `{ note }` (the reason they read; the NIDA number and ID photo are deleted); the applicant gets an Activity row and a push | `fn_admin_decide_seller_application` |
| POST | `/admin/sellers/:userId/suspend` · `/reinstate` | 🛡 | Suspend a seller (their products are hidden, open orders continue) or let them sell again (D-17) | `fn_admin_set_seller_suspended` |
| GET | `/admin/products?filter=&q=` · `/admin/products/:id` | 🛡 | Products newest first (all but deleted; HIDDEN, REPORTED or DELETED), by product, shop or username, with the shop's suspension and open reports · one product in any state: every photo, options, the shop, open reports, history (BR-SH-15) | `fn_admin_list_products` · `fn_admin_get_product` |
| POST | `/admin/products/:id/hide` · `/unhide` | 🛡 | Hide a product from Shops `{ note, reportId? }` (the seller reads the note in My shop; closes the report) or put it back | `fn_admin_set_product_hidden` |
| GET | `/admin/rooms?q=&state=` · `/admin/rooms/:id` | 🛡 | Udaku rooms (name or host; OPEN, CLOSED, DELETED) with members and open reports · a room with its latest 50 posts in any state, open reports and history (App Flow §16.11) | `fn_admin_list_rooms` · `fn_admin_get_room` |
| POST | `/admin/rooms/:id/close` · `/reopen` | 🛡 | Close a room `{ note, reportId? }` (BR-UD-09): no posts, no joining; the host sees the note as the reason | `fn_admin_set_room_closed` |
| POST | `/admin/room-posts/:id/hide` · `/unhide` | 🛡 | Hide / restore a room post; the host sees the note as the reason | `fn_admin_set_room_post_hidden` |
| POST | `/admin/rooms/:id/verify` · `/unverify` · `/admin/users/:id/verify` · `/unverify` | 🛡 | The verified mark on a room or an account (BR-UD-11), only ever from here | `fn_admin_set_room_verified` · `fn_admin_set_user_verified` |
| POST | `/admin/stories/:id/remove` | 🛡 | Remove a story for every app user `{ note, reportId? }` (BR-ST-08); no restore — it would have ended within a day | `fn_admin_remove_story` |
| GET / POST / DELETE | `/admin/invites` | 🛡 | List / create / revoke invite codes | `fn_admin_*_invite` |
| GET | `/admin/audit-log` | 🛡 | Moderation & admin actions | `fn_admin_list_audit` |
| GET / POST / PATCH | `/admin/admins` · `POST /admin/admins/:id/reset-2fa` | 👑 | Manage admin accounts & roles, reset 2FA | `fn_admin_*_admin`, `fn_admin_reset_admin_totp` |
| POST | `/admin/admins/:id/password` | 👑 | Set another admin’s password `{ newPassword, note }`: ends their sessions, unlocks the account (AP-09; `409 INVALID_STATE` for oneself) | `fn_admin_set_admin_password` |

## 6. Data-access strategy: Prisma + stored procedures (D-3)

### 6.1 What goes where

| Concern | Tool |
|---|---|
| Schema definition, migrations, seeds | **Prisma** (`schema.prisma`, `prisma migrate`) |
| Simple single-table reads by key (`GET /me`, `GET /media/:id`, config lookups) | **Prisma Client** |
| **Every write** (insert / update / delete) | **Stored procedure** (`fn_*`) — no direct table writes from application code |
| Complex reads (feed, profile grid, comments, notifications, search, admin queues, dashboard) | **Stored procedure** returning a table |
| Batch maintenance (purges, reconciliation, metrics) | **Batch functions (`fn_maint_*`)** — each call processes one batch in its own transaction; the worker loops until a call returns 0 |
| Password / token hashing, TOTP, presigning, image processing | **Node.js** (never in SQL) — procedures receive hashes and keys |

PostgreSQL terminology: all stored procedures are implemented as **functions** (`CREATE FUNCTION`) because they can return rows and run atomically inside one statement. `CREATE PROCEDURE` is not used: PostgreSQL forbids `COMMIT` inside a procedure that is `SECURITY DEFINER` or has a `SET search_path` clause, which our security model requires (SP-04). These functions are referred to as "stored procedures" throughout the documents.

### 6.2 Conventions

| ID | Rule |
|---|---|
| SP-01 | Naming: `fn_<verb>_<noun>` (request functions), `fn_admin_<…>` (admin), `fn_maint_<…>` (maintenance batches), `fn__<…>` (internal helpers, not granted to the app). |
| SP-02 | First parameter is always the acting identity: `p_viewer_id uuid` (user) or `p_admin_id uuid` (admin). Authorization rules that depend on data — ownership, block relationships, account status, admin role — are checked **inside** the procedure. |
| SP-03 | Reads: `LANGUAGE sql STABLE` where possible (planner can inline), else `plpgsql STABLE`. Writes: `LANGUAGE plpgsql VOLATILE`. |
| SP-04 | `SECURITY DEFINER` with `SET search_path = public, pg_temp`; owned by the migration role `jamii_owner`. |
| SP-05 | The runtime DB role `jamii_app` has `SELECT` on tables (for Prisma simple reads) and `EXECUTE` on `fn_*` only (not internal `fn__*` helpers) — **no INSERT/UPDATE/DELETE grants**. This makes "all writes go through stored procedures" enforced by the database, not by convention. |
| SP-06 | Each request activity = **one** procedure call = one round trip = one atomic unit (counters, notifications, audit rows included). |
| SP-07 | Return explicit, named columns (`RETURNS TABLE (...)`) shaped for the API response; never `SETOF table`. |
| SP-08 | Keyset pagination inside read procedures: parameters `p_cursor_time timestamptz, p_cursor_id uuid, p_limit int`; return `limit + 1` rows. A missing cursor is replaced by the sentinel `('infinity', 'ffffffff-…')` so a single predicate `(created_at, id) < (cursor)` serves every page with an index-friendly plan. If a procedure must both persist a change and report failure, it returns an `outcome` column instead of raising (a raise rolls back the transaction). |
| SP-09 | Side effects outside the DB (push, email, image processing, object deletion) are **not** done in SQL. Procedures return the IDs needed (e.g. `notification_id`, `media_ids_to_delete`) and NestJS enqueues jobs **after** the call commits. |
| SP-10 | No dynamic SQL built from user input. If `EXECUTE format()` is ever needed, only `%I`/`%L` with whitelisted identifiers. |

### 6.3 Source control, migrations & versioning

| ID | Rule |
|---|---|
| SV-01 | `backend/prisma/functions/**.sql` is the **source of truth**; each file contains one `CREATE OR REPLACE FUNCTION`. |
| SV-02 | Any change to a function file is shipped by a new Prisma migration that contains the full new definition. Script `npm run db:fn-migration -- <name>` creates the migration (`prisma migrate dev --create-only`) and appends the changed function files. |
| SV-03 | CI "drift check": apply all migrations to an empty database, then compare `pg_get_functiondef()` of every function with the source files; mismatch fails the build. |
| SV-04 | Signature changes are **expand → contract**: add the new signature (or `_v2`), deploy code that uses it, drop the old one in a later release. Never change a signature the currently deployed API still calls. |
| SV-05 | Function files are code-reviewed like application code; a PR that changes behaviour includes integration tests (§16). |

### 6.4 Error contract

Procedures raise business errors with a custom SQLSTATE in class `JA` whose last three digits are the HTTP status, and the stable API error code as the message:

```sql
RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'POST_NOT_FOUND';
RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'USERNAME_TAKEN';
RAISE EXCEPTION USING ERRCODE = 'JA403', MESSAGE = 'BLOCKED';
RAISE EXCEPTION USING ERRCODE = 'JA422', MESSAGE = 'UNDER_MINIMUM_AGE';
```

A global NestJS exception filter maps Prisma raw-query errors whose SQLSTATE starts with `JA` to `{ status: <last 3 digits>, code: <message> }`. Any other database error → `500 INTERNAL_ERROR` (details logged, never returned). Unique-violation `23505` raised from an unexpected constraint is logged as a bug.

### 6.5 Calling from NestJS

```ts
// infrastructure/db-procedures/posts.procedures.ts
const rows = await this.prisma.$queryRawTyped(
  likePost(viewerId, postId),          // generated from prisma/sql/likePost.sql:
);                                     //   SELECT liked, like_count, notification_id
                                       //   FROM fn_like_post($1::uuid, $2::uuid);
if (rows[0].notification_id) await this.notifyQueue.add('push', { id: rows[0].notification_id });
```

Each module has a thin typed wrapper; services never write SQL strings inline.

## 7. Authentication & authorization (mobile users)

| ID | Requirement |
|---|---|
| AU-01 | Passwords ≥ 8 chars, checked against a common-password list; hashed in Node with **Argon2id** (≥ 19 MiB, ≥ 2 iterations). |
| AU-02 | Access token: JWT, 15 min TTL, claims `sub`, `sid` (session family). Held in memory on device. |
| AU-03 | Refresh token: 256-bit random, 30 days, stored as SHA-256 hash; on device in `expo-secure-store`. |
| AU-04 | **Rotation with reuse detection** in `fn_rotate_refresh_token`: presenting a revoked token revokes the whole family. |
| AU-05 | Suspension, password change and account deletion revoke all refresh tokens (inside the respective procedures). Auth guard also checks cached `status` (≤ 60 s staleness). |
| AU-06 | Login errors never reveal whether the identifier exists. |
| AU-07 | **Minimum age 18 (D-6):** `dateOfBirth` is required at registration; `fn_register_user` rejects users under 18 (`UNDER_MINIMUM_AGE`) and a `CHECK` constraint guarantees no stored user is younger than 18 at registration time. DOB is never returned to other users. |
| AU-08 | Block rule (in procedures): a block in either direction returns `404` for profiles/posts and rejects follow/like/comment. |

## 8. Admin portal (D-5)

### 8.1 Requirements

| ID | Requirement |
|---|---|
| AP-01 | Separate React web app at `admin.<domain>`, static files served by nginx on our servers. Desktop-first (≥ 1280 px), usable on tablet. |
| AP-02 | **Separate admin accounts** in `admin_users` — admins are not app users and cannot log into the mobile app with admin credentials. |
| AP-03 | Roles: `SUPER_ADMIN` (everything + manage admins) and `MODERATOR` (reports, content, users, invites, audit log read). |
| AP-04 | **TOTP two-factor authentication is mandatory**; enrollment enforced on first login. Super-admin can reset another admin's 2FA (audited). **Temporary exception (owner, 2026-11-20, I.9):** `ADMIN_TOTP_REQUIRED=false` lets an admin who has set up an authenticator sign in with the password alone, on local and UAT only; the config refuses it with `NODE_ENV=production`. The database still opens a session only for an account with TOTP enabled, so a new admin enrols once either way. |
| AP-05 | Defence in depth: nginx serves the portal and `/api/v1/admin/*` only to an **IP allowlist** (office network) in UAT and production; all other addresses get `403`. The allowlist is kept in the deployment config, and changes are reviewed like code. |
| AP-06 | Every admin mutation requires a reason note and is written to `moderation_actions` (content/user actions) or `admin_audit_log` (logins, admin management, invite changes) inside the same stored procedure. |
| AP-07 | Admin sessions: idle timeout 60 min, absolute 12 h; failed logins rate-limited (5 / 15 min) and locked after 10 consecutive failures. |
| AP-08 | Admins see hidden content and reporter identities; users never see who reported them. |
| AP-09 | **A super-admin sets passwords, local and UAT only (owner, 2026-12-01, I.11).** With `ADMIN_SET_PASSWORDS=true` (default `false`; the config refuses `true` with `NODE_ENV=production`) a super-admin types a new password for an app user (8+ characters) or another admin (12+), common passwords refused, with a reason. It ends every session of that account; a user’s unused reset codes are spent and push tokens removed; an admin’s lock is lifted. Suspended or disabled accounts stay so, and 2FA is untouched. Never one’s own password (that needs the current one, `/admin/auth/password`). Logged as `SET_USER_PASSWORD` / `PASSWORD_SET`, never with the password. The portal learns it may offer this from `admin.canSetPasswords` in the session. An app access token already issued still works until it expires (15 min), as with Revoke all sessions. |

### 8.2 Admin session model

- Sign-in: email + password → a **5-minute challenge token** (`aud=admin-challenge`), then a TOTP code (`/totp/verify`), or on the first sign-in the authenticator enrolment (`/totp/enroll`, QR code + manual key). Wrong passwords **and** wrong codes count towards the lock after 10 failures; the count resets only when the whole sign-in succeeds. A code is accepted once (replay within its window refused).
- With `ADMIN_TOTP_REQUIRED=false` (not production), `POST /admin/auth/login` answers an enrolled admin with `{ totpRequired: false, enrollmentRequired: false, session }` and sets the refresh cookie; there is no challenge token and no step 2. Wrong passwords still count towards the lock.
- TOTP: RFC 6238 (SHA-1, 6 digits, 30 s, ±1 step). Secrets are stored AES-256-GCM sealed with a key outside the database (`ADMIN_TOTP_KEY`).
- Access token: JWT (15 min, `aud=admin`, claims `sub`, `role`, `sid`, `email`) signed with its own key (`ADMIN_JWT_SECRET`), held in memory in the browser.
- Refresh: opaque token in an **`HttpOnly; Secure; SameSite=Strict` cookie** scoped to `Path=/api/v1/admin/auth`, rotated on use (`admin_sessions`, reuse detection). Idle timeout 60 min, absolute 12 h.
- New admins: a super-admin creates the account and receives a **one-time temporary password** (App Flow §15.8). The first super-admin is created with `npm run admin:bootstrap`.
- CSRF: SameSite=Strict + refresh and logout require header `X-Admin-Client: 1`.
- CORS: only the admin origin (`ADMIN_ORIGIN`), `credentials: true`, only on `/api/v1/admin/*`; mobile routes do not enable CORS.
- Separate guard `AdminJwtGuard` (`aud=admin`) with role metadata (`@AdminAuth('SUPER_ADMIN')`); user tokens are rejected on admin routes and vice versa. Every admin procedure re-checks role, status and lock (`fn__assert_admin`).

## 9. Media pipeline (photos and video, R1)

```mermaid
sequenceDiagram
    participant M as Mobile
    participant A as API
    participant DB as PostgreSQL
    participant S as Object storage
    participant Q as Queue
    participant W as Worker
    M->>M: Pick photo, downscale ≤2048px, JPEG q85
    M->>A: POST /media/uploads {kind, mimeType, byteSize, purpose}
    A->>DB: fn_create_upload_intent → media row (PENDING_UPLOAD) + object key
    A-->>M: {mediaId, uploadUrl (PUT, 15 min), headers}
    M->>S: PUT bytes (progress, retry)
    M->>A: POST /posts {mediaIds, caption} + Idempotency-Key
    A->>S: HEAD object (exists, size)
    A->>DB: fn_create_post → post PROCESSING, post_media, assets UPLOADED
    A->>Q: enqueue media.process (after commit)
    A-->>M: 201 {post, status: PROCESSING}
    Q->>W: job
    W->>S: GET original
    W->>W: sharp: verify format, auto-orient, strip EXIF/GPS, variants, blurhash
    W->>S: PUT variants (immutable)
    W->>DB: fn_complete_media_processing → variants, asset READY, post PUBLISHED, counters
```

| ID | Requirement |
|---|---|
| MD-01 | Per kind. **Image:** JPEG, PNG, HEIC/HEIF, WebP; max 15 MB, max 8000×8000 px, min 320 px shortest side. **Video:** MP4 or QuickTime, max 150 MB, ≤ 60 s (a 61 s container is trimmed, longer is refused), purpose POST only. Enforced by CHECK constraints on `media_assets`; the API returns `UNSUPPORTED_MEDIA_TYPE` / `PAYLOAD_TOO_LARGE` for a mismatched pair. |
| MD-02 | Presigned PUT signs `Content-Type` and `Content-Length`; API re-checks with `HEAD`. |
| MD-03 | Worker validates the **decoded** format; failures call `fn_fail_media_processing` (asset + post FAILED). |
| MD-04 | Variants (WebP q≈80, metadata stripped): `thumb` 320×320, `feed` ≤ 1080 wide (aspect clamped 4:5…1.91:1), `avatar_s` 150, `avatar_m` 320. Video: `video_720` (MP4), `poster`, `thumb` — §9.1. |
| MD-05 | `original` private; variants public via CDN, `Cache-Control: public, max-age=31536000, immutable`. |
| MD-06 | Object keys generated server-side only: `users/{userId}/media/{mediaId}/original` and `…/{variant}.webp` (a video's rendition is `…/video_720.mp4`). |
| MD-07 | Unattached upload intents purged after 24 h (`fn_maint_cleanup_upload_intents`). |
| MD-08 | **Video moved into R1 (BRS §6.1).** The forward-compatible model was used as designed: `kind` VIDEO, `durationMs`, variants POSTER / VIDEO_720 and post `type` VIDEO were added without restructuring. What R2 still adds is the Reels surface: an HLS ladder, `fn_get_reels_feed`, view counts. |
| MD-09 | **Carousels (BR-CT-09).** A post holds 1–10 photos at `post_media.position` 0–9, in the order sent. It publishes only when **every** item is READY (`fn_complete_media_processing` already waited for all of them), so a carousel never appears half-made. |

### 9.1 Video (BR-CT-07/08)

The phone uploads the recording **as it is** (no on-device re-encode: minutes of battery for a job the server does anyway), through the same upload intent and presigned PUT as a photo. The worker then:

1. streams the original to a temporary directory — never into a Buffer, since it may be 150 MB — and removes the directory whatever happens;
2. reads it with `ffprobe`: a file with no video track, no duration or over 61 s is `InvalidVideoError` → `fn_fail_media_processing`, no retry. A quarter-turn rotation (how phones store portrait) swaps width and height;
3. transcodes with `ffmpeg` to **one** H.264 Main / AAC MP4: long edge ≤ 1280, short edge ≤ 720, never upscaled, even dimensions, `-t 60`, `-map_metadata -1` (no GPS or camera tags, BR-CT-06), `+faststart` so playback starts before the download ends, `yuv420p` for older Android decoders;
4. takes the poster from the first frame of the **transcoded** file, so it matches what plays, and derives `thumb` (320×320) and the blurhash from it;
5. calls `fn_complete_media_processing(…, p_duration_ms)`.

`ffmpeg` and `ffprobe` are installed in the API/worker image (`apk add ffmpeg`, ~80 MB); `FFMPEG_PATH` / `FFPROBE_PATH` override the binaries. There is **no adaptive (HLS) ladder** in R1: one rendition costs a tenth of the CPU and a third of the objects, and the surface that would want it (Reels) is R2. A transcode times out after 10 minutes and is retried by BullMQ like any transient failure.

**Playback (mobile).** A video post shows its poster with a play button and its length; it **does not autoplay**, because autoplay spends a prepaid bundle on posts nobody chose to watch (BRS §11). Tapped, it plays muted and looped with a mute control (`expo-video`, a native module: shipping it needs a new build, not an EAS Update).

## 10. Feed

| ID | Requirement |
|---|---|
| FD-01 | **Fan-out-on-read**, chronological: posts by followed users + own, `PUBLISHED`, author `ACTIVE`, no block either way — implemented in `fn_get_home_feed` (Schema §7.4). |
| FD-02 | Order `created_at DESC, id DESC`; keyset cursor `(createdAt, id)`; page size 20. |
| FD-03 | `fn_get_home_feed` returns feed rows **already joined** with author, media variants and `liked_by_me` — one round trip, no N+1. |
| FD-04 | P95 < 50 ms at 10k users / 1M posts (verified on seeded data in Plan task 1.13). |
| FD-05 | The author's own `PROCESSING` posts are returned **by `fn_get_home_feed` itself** (others' never are; FAILED never are), and the app refreshes the feed as soon as `POST /posts` returns, so a post is on screen at once with a "Processing…" placeholder and fills in when published (BR-FD-12). This replaced a client-side-only plan that left the feed unchanged after sharing — for a video, for as long as transcoding took. |
| FD-06 | **Hashtags (BR-FD-10/11).** Parsed from the caption in SQL (`fn__sync_post_hashtags`) on create and on every caption edit: `#` + 1–64 letters/digits/`_`, not preceded by one of those; stored lower-case without `#`; ≤ 30 per post. A tag's list (`fn_get_hashtag_posts`) is **not** limited to followed accounts — it is how people are found — but applies every other feed rule. The app finds the tags in the caption text with the same rule rather than receiving a second list. |
| FD-07 | **Replies (BR-FD-08/09).** One level: a reply to a reply is re-pointed at its parent. `posts.comment_count` counts replies too, and a reply counts only while it **and** its parent are visible — the rule `fn_maint_reconcile_counters` recomputes. Deleting a top-level comment deletes its thread; hiding one (admin) removes the thread from the count and unhiding restores exactly the replies still visible in their own right. A reply notifies the parent comment's author (`REPLY`), not the post's author. |

## 11. Notifications, search & sharing

| ID | Requirement |
|---|---|
| NT-01 | Like/comment/follow procedures insert the notification row in the same transaction and return `notification_id`; push is enqueued after commit. |
| NT-02 | No self-notifications; LIKE and FOLLOW deduplicated (partial unique indexes). |
| NT-03 | Push via Expo Push API, batched; invalid tokens removed; payload contains IDs + localised text only. |
| NT-04 | Mobile fetches unread count on foreground and after push; no polling, no websockets in R1. |
| SR-01 | `fn_search_users`: `pg_trgm` on username and display name; prefix first; 20 results; blocked users excluded. |
| SH-01 | `shareUrl = https://<domain>/p/{postId}`; Android App Links + iOS Universal Links for `/p/*`, `/u/*`; `jamiiair://` scheme fallback. |
| SH-02 | Minimal static landing page for `/p/*`, `/u/*` with store links; no post content public in R1. |

## 12. Product analytics (no AI/ML in R1)

| ID | Requirement |
|---|---|
| PA-01 | PostHog events: `app_open`, `signup`, `login`, `post_created`, `like`, `comment`, `follow`, `profile_view`, `share_tapped`, `upload_failed`. User ID only, no other PII. |
| PA-02 | Daily KPIs (BR-DI-01) computed by `fn_maint_compute_daily_metrics` into `daily_metrics`; shown on the admin dashboard. |
| PA-03 | AI/ML (ranking, recommendations, ML moderation) is **out of scope** for R1 (D-4) and will be specified in a separate document before R3. Nothing in R1 depends on it. |

## 13. Security requirements

| ID | Requirement |
|---|---|
| SE-01 | TLS 1.2+ everywhere outside local dev; HSTS. |
| SE-02 | `helmet` headers; CORS only for the admin origin on `/api/v1/admin/*`. |
| SE-03 | All SQL via stored procedures or parameterised Prisma calls; no string-built SQL (SP-10). |
| SE-04 | DB least privilege: `jamii_app` cannot write tables directly (SP-05); migrations run as `jamii_owner`; no superuser at runtime. |
| SE-05 | Global `ValidationPipe`; max JSON body 100 KB; `ParseUUIDPipe` on IDs. |
| SE-06 | Secrets only in env/secret manager; config validated at boot. Admin TOTP secrets encrypted at rest (AES-256-GCM, key from secret manager). |
| SE-07 | Logs redact `password`, `token`, `refreshToken`, `authorization`, `cookie`, `email`, `dateOfBirth`, `totp` **at any depth**, and email addresses, push tokens and JWTs **inside any string**, error messages and stacks included (`scrub.ts`, review 09 F1). |
| SE-08 | Storage bucket private; only variant prefixes exposed via CDN; presigned URLs ≤ 15 min. |
| SE-09 | Dependency scanning in CI (`npm audit --omit=dev --audit-level=critical` in every app's workflow); no known critical CVEs at release; lower severities triaged in [09](09-security-review.md) §4. |
| SE-10 | Admin portal: §8 (separate accounts, 2FA, IP allowlist, audited actions, session limits). |
| SE-11 | Behind a reverse proxy, the API believes `X-Forwarded-For` from that proxy only (`TRUST_PROXY`), so per-IP rate limits count clients, not the proxy; trusting every hop is refused at boot (review 09 F2). |

### 13.1 Security responsibilities: backend vs stored procedures

Security is **layered**. NestJS is the first gate; stored procedures and database constraints are the last line. A bug in one layer alone must not expose data or allow an unauthorized change.

| Concern | Backend (NestJS) | Stored procedure / database |
|---|---|---|
| Authentication: password hashing, JWT, refresh-token generation and hashing, admin TOTP | **Owns it.** Uses audited libraries. | Never. Receives hashes only; stores and compares them. |
| Rate limiting, IP and user-agent checks, CORS, security headers | **Owns it** (it has the HTTP context). | — |
| Input shape: types, lengths, formats, UUIDs | **First check** (`ValidationPipe`, `ParseUUIDPipe`). | **Re-checks** business limits (caption length, note required, age ≥ 18). |
| Role checks (user vs admin, moderator vs super-admin) | **First check** (guards: `JwtAuthGuard`, `AdminJwtGuard`, `AdminRolesGuard`). | **Re-checks** (`fn__assert_admin`). |
| Data-dependent authorization: ownership, blocks, account status | May check early for better error messages. | **Main enforcement.** Every procedure checks against current data, inside its transaction. |
| Multi-step writes: counters, notifications, invite use, token rotation | Never splits them across calls. | **Owns it.** One procedure = one atomic transaction (no race conditions). |
| Data integrity: unique, foreign keys, 18+, no self-follow/block | — | **Owns it.** Constraints are the final guarantee (Schema §5). |
| External calls (S3, push, email) and secrets | **Owns it.** | Never. Returns the IDs Node needs; holds no external credentials. |
| Audit trail of admin actions | Passes admin ID and note. | **Owns it.** Audit row written in the same transaction as the action, so it can't be skipped. |

**Rules that keep this split secure**

| ID | Rule | Verified by |
|---|---|---|
| SR-01 | The runtime database role `jamii_app` has **no INSERT / UPDATE / DELETE** privileges and no `SELECT` on secret columns (`password_hash`, `date_of_birth`, `totp_secret_enc`, token hashes). Without this, stored procedures give no security benefit. | Automated test in CI: as `jamii_app`, a direct `UPDATE users …` must fail. Plan tasks 1.3 and 1.11. |
| SR-02 | Migrations run as `jamii_owner`; the runtime never connects as the owner or a superuser. | Config review; separate connection strings (Plan task 2.2). |
| SR-03 | Every `SECURITY DEFINER` function sets `SET search_path = public, pg_temp`. | CI query over `pg_proc` fails the build if any `fn_*` lacks it. |
| SR-04 | No dynamic SQL built from input inside procedures; `EXECUTE format()` only with `%I`/`%L` and allow-listed identifiers. | Code review checklist; CI grep for `EXECUTE` in `prisma/functions/`. |
| SR-05 | Plaintext passwords, raw tokens, reset codes and TOTP codes **never** reach SQL, so database logs (slow-query, `auto_explain`, errors) can't leak them. | Code review; log sampling in UAT. |
| SR-06 | Every procedure has integration tests for each authorization case: owner, other user, blocked user, suspended user, wrong admin role. | Definition of Done (Plan §2). |
| SR-07 | Database errors other than `JA*` business errors return a generic `500 INTERNAL_ERROR`; SQL text, constraint names and stack traces are logged, never returned. | API e2e tests. |

## 14. Performance budgets & capacity

| Metric | Budget |
|---|---|
| API P95 (common reads) | < 300 ms server-side; < 500 ms incl. in-country network |
| API P99 | < 1 s |
| Stored-procedure P95 (feed, grid, comments, notifications) | < 50 ms |
| Feed page image payload (20 posts) | < 2 MB |
| Cold start to interactive feed (mid-range Android, 4G) | < 3 s |
| Scrolling | 60 fps target |
| Crash-free sessions | > 99 % |
| Admin portal page load (desktop broadband) | < 2 s |

Capacity model (10k DAU): ≈ 500k feed requests/day ≈ 6 req/s average, ~60 req/s peak — a single well-indexed PostgreSQL instance handles this.

## 15. Observability

| ID | Requirement |
|---|---|
| OB-01 | JSON logs: `requestId`, `userId`/`adminId`, `route`, `status`, `latencyMs`, `errorCode`, `procedure` (name of SP called). |
| OB-02 | Sentry for API, worker, mobile and admin portal. |
| OB-03 | Metrics: per-route rate/errors/P50/P95/P99; per-procedure call time; queue depth, job latency, failures. |
| OB-04 | `pg_stat_statements` + `track_functions = 'pl'` enabled to measure per-function time; slow-query log ≥ 200 ms. |
| OB-05 | Alerts: 5xx > 2 % for 5 min; P95 > 1 s for 10 min; failed jobs > 10/h; backup missing > 26 h; admin login failures spike. |

## 16. Environments, deployment & testing

| Env | Infra |
|---|---|
| `local` | Docker Compose (Postgres, Redis, MinIO, Mailpit); API, worker and admin dev server run locally. |
| `uat` | User acceptance testing. Same Docker Compose stack as production on the UAT server, whose address comes from the environment variable **`UAT_SERVER_IP`** (deploy scripts, CI secrets and app config read it; it is never hard-coded or committed). Fake seed data. Reached by IP until a domain exists; admin portal behind the IP allowlist. |
| `production` | *Later stage (D-12).* Docker Compose on our servers in a Tanzanian data centre: 1 API + 1 worker container, **PostgreSQL 18** (self-managed; daily backups + WAL archiving for PITR), Redis, **MinIO**, **nginx** (TLS via Let's Encrypt, reverse proxy, media cache, admin portal static files + IP allowlist). |

| ID | Requirement |
|---|---|
| DP-01 | One Docker image for API and worker (`node dist/main`, `node dist/worker`). |
| DP-02 | `prisma migrate deploy` (tables **and** stored procedures) runs before new code takes traffic; migrations backward compatible (SV-04). |
| DP-03 | CI on every PR: lint, typecheck, unit, integration (Testcontainers), **SP drift check**, build (backend, mobile typecheck, admin build). |
| DP-04 | Mobile via EAS Build/Update; admin portal built in CI and deployed to nginx per environment. |
| DP-05 | PostgreSQL: daily backups + WAL archiving for PITR (pgBackRest), with a copy kept off the database server; MinIO: bucket mirrored to a second disk or server. **Restore drill before pilot**, quarterly after. |
| DP-06 | Deploy = CI builds the image and pushes it to GitHub Container Registry; the server pulls it, runs migrations, then restarts API and worker with `docker compose up -d`. |
| DP-07 | Servers: firewall (only 80/443 public, SSH by key from allowlisted IPs), automatic security updates, disk-space and container-health alerts. |

| Test layer | Scope | Tooling |
|---|---|---|
| Stored-procedure integration | **Every `fn_*`**: happy path, each `JA` error, authorization (owner / other / blocked / suspended), counters and notifications side effects | Vitest + Testcontainers (call procedures directly) |
| Unit | Node-side logic: hashing, token handling, cursor codec, error mapping | Vitest |
| API e2e | Every endpoint incl. cross-user access attempts; admin vs user token separation | Supertest |
| Upload security | Wrong MIME, oversized, non-image bytes, foreign `mediaId`, expired intent | Supertest + MinIO |
| Mobile E2E | Core loop | Maestro |
| Admin E2E | Login + 2FA, resolve report, hide post, suspend user | Playwright |
| Load | Feed, like, comment, upload intent at 10× pilot and 10k-DAU model | k6 |

## 17. Scaling path

| Stage | Users | Add | Trigger |
|---|---|---|---|
| 1 | ~10 | 1 API, 1 worker, Postgres, Redis, MinIO + nginx (one Docker Compose stack) | — |
| 2 | 100–1,000 | PgBouncer (transaction mode — compatible with stored-procedure calls), Redis HA | DB connections > 60 % |
| 3 | 1,000–10,000 | 2+ API instances, read replica for read-only procedures, Redis cache for profiles/unread counts, third-party CDN in front of nginx if bandwidth requires | API CPU > 60 %; feed P95 > 300 ms |
| 4 | 10,000+ | Fan-out-on-write for large accounts, dedicated search, service extraction | Feed SP P95 > 100 ms after tuning |

## 18. Architecture decision records

| ADR | Decision | Status |
|---|---|---|
| ADR-001 | Modular monolith (NestJS) with API + worker processes | Accepted |
| ADR-002 | React Native + Expo for mobile | Accepted (D-2) |
| ADR-003 | Prisma for schema/migrations/simple reads; **stored procedures for all writes and complex reads**; DB-enforced via grants | Accepted (D-3) |
| ADR-004 | Direct-to-storage presigned uploads; `media_assets` model | Accepted |
| ADR-005 | Chronological fan-out-on-read feed | Accepted |
| ADR-006 | Redis + BullMQ from the media worker (Plan task 2.7) | Accepted |
| ADR-007 | Rotating refresh tokens with reuse detection | Accepted |
| ADR-008 | UUIDv7 primary keys | Accepted |
| ADR-009 | Reels in Release 2; media model video-ready in R1 | Accepted (D-1) |
| ADR-010 | Separate admin portal (React web) with separate admin accounts + mandatory TOTP | Accepted (D-5) |
| ADR-011 | 18+ platform, DOB verified server-side | Accepted (D-6) |
| ADR-012 | No AI/ML in R1 | Accepted (D-4) |

### 18.1 Known trade-offs of ADR-003 and how they are handled

| Trade-off | Mitigation |
|---|---|
| Business logic split between TypeScript and PL/pgSQL | Clear rule (§6.1): data rules in SQL, integrations in Node. |
| Harder to unit-test SQL | Every procedure has Testcontainers integration tests (§16). |
| Function changes can drift from source control | SV-01…SV-03 (source files + migration + CI drift check). |
| Deploy ordering between functions and API code | Expand → contract signatures (SV-04). |
| Scaling CPU-heavy logic on the DB | Keep heavy computation (hashing, images) in Node; procedures do set-based data work only. |

## 19. Kidili — technical direction (BRS §6.3, 2026-10-31)

This section sets the **direction** for what Kidili adds. Each Plan stage (K1–K6) turns its part
into exact endpoints, procedures and tests, and updates §5 and Schema §20 as it is built — the same
way §5.1 grew with the earlier increments. Nothing here changes ADR-001 to ADR-012: it is still one
NestJS API, one worker, PostgreSQL with stored procedures, Redis, MinIO and nginx.

### 19.1 What changes per layer

| Feature | Database | Backend | Mobile | Admin portal |
|---|---|---|---|---|
| Kidili brand & nav (K1) | — | Push titles, share-page and email texts say Kidili | Tokens, wordmark, icon, splash, `name` in `app.json`, the new tab layout and Home top tabs. **New `preview` APK** (name and icon are native) | Name and colours |
| The Ocean (K2) | `fn_get_ocean_feed` (video posts, public + followed, newest first, visibility rules), `post_views`, `fn_record_post_view`, `posts.view_count` | `GET /ocean`, `POST /posts/:id/view` | Vertical pager (FlashList, paging), one player at a time (`expo-video`, already in the APK), preload-next rule | Views on post detail |
| Stories (K3) | `stories`, `story_views`, `story_likes`; `fn_create_story`, `fn_get_story_tray`, `fn_get_user_stories`, `fn_view_story`, `fn_maint_expire_stories` | `/stories` endpoints; upload intent `kind: STORY`; expiry job in the worker deletes media from MinIO | Stories tab, viewer, camera/text tool, story rings | Reported stories, Remove |
| Udaku rooms (K4) | `rooms`, `room_members`, `room_posts` (+ media, polls), `room_reactions`, `room_poll_votes`; procedures per action | `/rooms` endpoints; push fan-out per room through BullMQ with the 10-minute coalescing rule | Udaku tab, room, composer, Start a room | Rooms page, Hide post, Close room |
| Chat (K5) | `conversations`, `conversation_members` (last read, muted, request state), `messages` (client id, kind, reply-to-story / product / post); procedures for send, list, read, request accept/decline, delete | **Real-time gateway** (§19.2), REST for history and sending as a fallback, chat pushes | Chats list, conversation, attachments, sending queue | Reported message view |
| Shops (K6) | `seller_applications`, `sellers`, `products` (+ media, options, stock), `cart_items`, `orders`, `order_items`, `order_events`, `payment_bills`, `payment_attempts`, `payment_callbacks`, `shop_agents`, `deliveries`, `delivery_locations` (§19.4; no payouts or ledger, D-23) | `/shops`, `/cart`, `/checkout`, `/orders`, `/payments`, `/deliveries`; **payments module** with the Jamii gateway adapter, a fake provider and a callback endpoint; payment and delivery jobs; private bucket for ID photos (§19.5) | Shops tab, product, cart, checkout, pay, my orders, apply, my shop, delivery agents, deliveries | Seller applications, Products, Orders, Payments |

### 19.2 Real-time connection (Chat; payment and delivery tracking)

- **WebSocket** through NestJS's gateway with **Socket.IO** (`@nestjs/websockets`,
  `@nestjs/platform-socket.io`) and its **Redis adapter**, so a second API instance (§17 stage 3)
  works without change. nginx proxies the upgrade on the existing API host.
- The app opens one connection while in the foreground, authenticated with the **access token**
  (refreshed and reconnected when it rotates), and closes it in the background — push covers the
  rest (NFR-10). No new native module: the Socket.IO client is JavaScript.
- Sending goes through a stored procedure first (the source of truth), then the event is published
  to the recipient's room `user:<id>`. A message carries a **client id**; sending it twice returns
  the first one (BR-CH-10).
- Events: `message.new`, `message.read`, `message.deleted`, `typing`, `presence`; later
  `room.post`. Shops (K6c–K6f, §19.4) adds `order.updated`, `payment.updated`, `delivery.updated`,
  `delivery.location` and `agent.invite` on the same connection and `user:<id>` rooms: payloads carry
  ids, states and a `seq`, never addresses, phones or items, and the app catches up through
  `GET /orders/:id/events?after=<seq>` after a reconnect.
- Rate limits per user on sends and typing events; message length cap; photos through the normal
  upload intent (`kind: MESSAGE`), private to the two people (presigned GET only for members).

**As built (K5.1, K5.3, 2026-11-04).** `ChatGateway` at path `/api/v1/socket`, WebSocket transport
only, `@nestjs/websockets` + `@nestjs/platform-socket.io` 12 and `@socket.io/redis-adapter` 8
(`RedisIoAdapter`, two Redis connections of its own) — open-source, no cost. The token goes in
`auth.token`; an invalid one gets `auth.failed` and is disconnected; the account must be ACTIVE
(checked on connect; a suspension takes effect at the next connect, the REST calls refuse at
once). Each socket joins `user:<id>`. **Sending is REST** (`POST /chats/messages`), not a socket
event: one path, retry-safe by `clientId`, with the normal validation and rate limit; the API
publishes after commit. Events out: `message.new` (to both people, so your other devices follow),
`message.read`, `message.delivered`, `message.deleted`, `typing`, `request.accepted`. Events in:
`typing { conversationId }` (passed on at most every 2 s per chat, only while you may write to
them) and `delivered`; connecting counts as delivered. The HTTP guards (token, app version,
throttler) pass over socket events: the gateway authenticates the connection itself.
**Presence** ("online", "last seen") is not built. **Pushes**: a `message` job on the
notifications queue, delayed 4 s, sent by `PushProcessor.pushMessage` unless the message was read
(or deleted, muted, declined) meanwhile; a request shows only "X sent you a message request".
**Private photos**: a `MESSAGE` upload's variants are written without a file extension, so the
bucket's public read (`*.webp`, `video_720.mp4`) does not cover them, and the API signs a 15-minute
GET for the two members (and for a moderator on a report). **UAT**: phones reach the API directly
on :4011, so no proxy change is needed; behind nginx in production the `/api/` location must pass
`Upgrade` / `Connection` headers.

### 19.3 Expiry and counters

- Stories expire by a `expires_at` filter in every read (exact) and a worker job that deletes rows
  and objects after 24 h plus a grace period (storage).
- Views (Ocean, stories, room posts) are written once per viewer with `ON CONFLICT DO NOTHING`, and
  counters updated in the same procedure, as likes are today (Schema §8.3).

### 19.4 Payments and delivery (D-23, D-24)

Rewritten 2026-11-20 from [11 Cart, payment and delivery design](11-payment-design.md), with
[10 Payment gateway integration](10-payment-integration.md) for the wire format and
[12 Payment security](12-payment-security.md) for the controls (SP-01…SP-20). Those three hold the
detail; this section is the direction. It replaces the payout, holding-account and ledger design of
D-20, D-21.

- **Where the money goes (D-23).** The buyer pays **straight into the seller's Lipa merchant
  account**: each order's bill names the seller's `lipa_code` as the merchant. Kidili holds no money,
  makes no payouts and keeps no ledger. Refunds are the seller's to make; Kidili records them.
- **Provider (D-24).** The **Jamii billing gateway** the ordering platform uses: a bill per order
  (G1), a push prompt to the phone (G2 Jamii Wallet / T-Pesa, G3 M-Pesa, Mixx, Airtel, HaloPesa,
  Azam Pesa), Visa / Mastercard on a hosted card page (G4), a status query (G5) and a signed,
  encrypted callback (G6). Requests are AES-256-CBC + RSA-OAEP envelopes signed with HMAC-SHA256
  (integration §3). A `PaymentProvider` interface has a `FakePaymentProvider` (local, tests, UAT
  until the credentials come) and a `JamiiGatewayProvider`; `PAYMENTS_PROVIDER` picks one.
- **One shop, one order, one bill (P-1).** Checkout is per shop because a bill pays one merchant.
  `fn_place_order` reserves stock (`product_options.reserved`) and writes the order and its bill
  in one transaction; the API then asks the gateway for the bill. Unpaid orders are cancelled after
  **30 minutes** (P-6, a setting) and the stock released.
- **States in the database** (ADR-003): every move is a procedure that locks the rows and appends an
  `order_events` row. Order `AWAITING_PAYMENT → PAID → SENT | READY_FOR_PICKUP → DELIVERED →
  COMPLETED`, with `CANCELLED`, `PROBLEM_RAISED`, `REFUNDED`. Bill `PENDING → ISSUED → PAID`
  (`FAILED`, `CANCELLED`). Attempt `CREATED → SENT → SUCCEEDED | FAILED | EXPIRED | SUPERSEDED`,
  with `PENDING_CONFIRMATION` and `HELD`. Delivery `UNASSIGNED → ASSIGNED → COLLECTED → ON_THE_WAY →
  DELIVERED | FAILED`.
- **Money rules (NFR-09).** Amounts are `bigint` shillings. An attempt row (with its idempotency
  key) is written **before** the gateway is called. A callback is applied only after its HMAC
  signature, timestamp and checksum check out (decrypting it proves nothing: SP-01…SP-03), once per
  callback reference, and only when its amount and merchant match the bill — otherwise the payment
  is **HELD** for an admin (SP-05). A success that arrives after a timeout or a second success is
  never lost: the order is paid late, or flagged *refund owed* / *double paid*. Reconciliation is
  attempts and callbacks against the gateway's statement by bill reference.
- **Live tracking.** The procedures write first; the API (or the worker, through
  `@socket.io/redis-emitter`) publishes `order.updated`, `payment.updated`, `delivery.updated`,
  `delivery.location` and `agent.invite` on the chat connection (§19.2) after commit. Each event
  carries `seq` (the `order_events` id); the app catches up with `GET /orders/:id/events?after=` on
  reconnect, and the pay screen also polls `GET /payments/:id` every 5 s.
- **Delivery (P-3…P-5).** Delivery agents are Kidili accounts a seller adds to their shop. The agent
  marks the parcel collected and starts the trip; while on the way the app sends foreground location
  every 15 s / 50 m in batches, and the buyer sees when and about how far away it was last seen.
  The buyer's **4-digit handover code** (stored as an HMAC, five tries) marks it delivered. Live
  location needs `expo-location`, so a new native build.
- **Completion (P-7).** A worker job completes orders DELIVERED for **3 days** with no problem
  raised; the buyer can confirm sooner. Nothing is paid out at completion.
- **Receipts, sales and transactions (K6 P8).** A paid order's receipt is a PDF the API draws itself
  (`receipt-pdf.ts`: the standard Helvetica fonts, nothing embedded, no PDF library in the image).
  The phone's browser carries no token, so `POST /orders/:id/receipt-link` (buyer or seller, paid
  orders only, else 409 `RECEIPT_NOT_AVAILABLE`) returns `/receipts/<token>`: the order, the viewer,
  the language and an expiry 10 minutes away, HMAC-SHA256-signed with a key derived from
  `AUTH_CODE_SECRET`. `GET /receipts/:token` is public, checks the signature and the time, reads the
  order **as that viewer** and answers `application/pdf` as a download (`no-store`); a wrong or old
  link is a plain 404; like the payment callback it is left out of the OpenAPI spec. `GET /me/sales?from=&to=` gives the seller's totals per Tanzanian day
  (`fn_get_shop_summary`); `GET /orders?role=seller&from=&to=` lists the orders placed on those days,
  each with how it was paid. Checkout now sends `order.updated` to the seller too, so Transactions
  shows an order the moment it is placed.
- **The callback endpoint** `POST /api/v1/payments/callback` is public, outside the user rate limit
  (it has its own), and answers in the gateway's format (integration §4.6). The card page returns to
  `GET /pay/return`, which proves nothing: the API asks G5 (SP-17).

### 19.5 Seller identity data (NFR-11)

ID photos go to a **private MinIO prefix** that nginx never serves; the admin API hands out a
short-lived presigned GET to an admin who opens the application, and logs that it did. NIDA
numbers are stored encrypted at the application level (key from the environment), shown masked,
and deleted with the photo on rejection or when a seller leaves.

**As built (K6a, 2026-11-04):** the API seals the NIDA number with AES-256-GCM (`SecretBox`) under a
key derived from `ADMIN_TOTP_KEY` and a fixed label, so it is not the TOTP key and UAT needs no new
secret; production may give it a key of its own (Release Readiness 08). Only the last four digits
are stored readable. The ID photo is processed like a chat photo — variants without a file
extension, outside the bucket's public read — and the admin's link is valid 5 minutes.

**Lipa merchant login (K6a.2, 2026-11-18).** Selling on Kidili is for Lipa merchants. Apply to sell
starts with the applicant's Lipa code and password; the API (`LipaMerchantClient`) POSTs
`{ LipaCode, Passphrase }` to `LIPA_MERCHANT_SHOP_AUTH` (15-second timeout) and reads
`{ Status: 0, Error: false, Data: {…} }` as signed in. Anything else with a status below 500 is a
refusal — Lipa answers a wrong password or an unknown code with HTTP 400
`{ Status: 1, Error: true, Data: [], ErrorCode: "UNK-5031", Message }` (checked against the live
system 2026-11-18; `ErrorCode` and `Message` are logged, nothing about the account); a 5xx, no answer or an answer that is not Lipa's JSON is *unavailable* (503, "try again
later"), so a wrong password is never reported as an outage or the other way round. The password is
passed through once and never stored or logged (`passphrase`, `merchantToken` and `nidaNumber` are
redacted keys in the logs); Lipa's own session `token` is dropped. From `Data` the API keeps the
display name, first + middle + last name, `jamii_no` (the NIDA number, used only when it is 20
digits), TIN, phone, cash-out number and provider, and business city. It answers with what the
form starts from and a **merchant token**: those details sealed with AES-256-GCM under a key derived
from `ADMIN_TOTP_KEY` and its own label, bound to the user, valid 30 minutes. The application
carries the token, so the name and NIDA number stored are Lipa's, never what the phone says. A
cash-out provider maps to a payout network only when Kidili pays to it (M-Pesa, Tigo Pesa / Mixx,
Airtel Money; not T-PESA or banks). Five refused sign-ins to one Lipa code in an hour stop further
tries for that code (a Redis counter), so Kidili is never the way to guess a merchant's password or
to trip Lipa's own lock-out. The Lipa merchant system is on a private network: the API server must
reach it, a phone never does. Unset `LIPA_MERCHANT_SHOP_AUTH` → 503 `MERCHANT_UNAVAILABLE`.

### 19.6 New ADRs

| ADR | Decision | Status |
|---|---|---|
| ADR-013 | Kidili is a rename of what users see only; app ID `tz.jamiiair.app`, scheme and code names stay (D-14) | Accepted |
| ADR-014 | Real-time chat over WebSocket (Socket.IO + Redis adapter) inside the existing API; push when the app is closed | Accepted (K5.1, 2026-11-04: §19.2 as built) |
| ADR-015 | Payments through a licensed mobile-money aggregator behind a `PaymentProvider` adapter; order and money states in stored procedures with a double-entry ledger | Proposed (K6); provider pending (D-21) |
| ADR-016 | The Ocean is a feed over existing video posts, not a new content type | Accepted (K2.1–K2.2: `fn_get_ocean_feed` over `posts`, Schema §22) |
| ADR-009 | *Amended:* the vertical feed is now The Ocean (R1); only HLS, trim and resumable upload remain R2 | Amended 2026-10-31 |
