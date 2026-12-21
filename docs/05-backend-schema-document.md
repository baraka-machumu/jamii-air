# Jamii Air — Backend Schema Document

| | |
|---|---|
| **Document** | 05 — Backend Schema |
| **Version** | 1.23 (2026-12-21: §35 the counter recount takes `FOR NO KEY UPDATE`, so it no longer deadlocks with a like or comment) · 1.22 (2026-12-02: §34 the seller's sales summary; `fn_get_orders` takes days and says how an order was paid; K6 P8) · 1.21 (2026-12-02: §33 payment settings set in the portal) · 1.20 (2026-12-01: §32 payment review: payment history, HELD guards; K6 P7) · 1.19 (2026-12-01: §31 a super-admin sets passwords, I.11) · 1.18 (2026-11-23: K6 P2 — Activity and pushes carry the order; the payment sweep's RECENT list; §30) · 1.17 (2026-11-20: Kidili K6c–K6f in the database — cart, orders, bills, payment attempts and results, delivery agents, deliveries and their locations; 60 procedures with their helpers; §30) · 1.16 (2026-11-18: Kidili K6a.2 — the Lipa merchant account on `seller_applications` and `sellers`, `fn_check_seller_merchant`, one Lipa account per shop; §29) · 1.15 (2026-11-18: Kidili K6b catalogue in the database — `products`, `product_media`, `product_options`, seventeen procedures, product reports and the portal's hide; see §28) · 1.14 (2026-11-04: Kidili K6a sellers in the database — `seller_applications`, `sellers`, eight procedures, the sealed NIDA number and the private ID photo; see §27) · 1.13 (2026-11-04: Kidili K4.2 Udaku rooms in the database — `rooms`, members, posts with media and polls, reactions, the room procedures and six admin ones, room reports, the verified mark; see §26) · 1.12 (2026-11-04: Kidili K5.2 Chat in the database — `conversations`, `conversation_members`, `messages`, twelve procedures, message reports; see §25) · 1.11 (2026-11-03: Kidili K3.2 Stories in the database — `stories`, `story_views`, nine procedures, the expiry job, story reports; see §24) · 1.10 (2026-11-03: Kidili K2.5 — `fn_admin_get_post` returns `view_count`; see §23) · 1.9 (2026-11-01: Kidili K2.1 The Ocean in the database — `post_views`, `posts.view_count`, `fn_get_ocean_feed`, `fn_record_post_view`; see §22) · 1.8 (2026-11-01: Kidili K1.5 saved posts built — `saved_posts`, three new procedures, `saved_by_me` on the feed and post detail; see §21) · 1.7 (2026-11-01: §20 draft follows the answers to Q-K1…Q-K8 — reactions enum, verified flags, delivery fee per shop, no commission) · 1.6 (2026-10-31, BRS §6.3 Kidili: **planned** tables for the Ocean, Stories, Udaku rooms, Chat and Shops in §20, not built yet) · 1.5 (increment A 2026-10-27, BRS §6.2: private accounts — `users.is_private`, `follow_requests`, the visibility rule; see §19) · 1.4 (R1 scope change 2026-10-16: video, carousels, replies, hashtags, own processing posts in the feed; see §18) · 1.3 (Phase 2 API review: `fn_change_password` and five changed procedures; see §17) |
| **Status** | **Approved** — 2026-10-11 |
| **Date** | 2026-10-09 |
| **Scope** | PostgreSQL schema (Prisma), stored procedures, grants, object storage layout, Redis, retention |
| **Related** | [02 TRD §6 data-access strategy](02-technical-requirements-document.md) · [00 Review](00-README.md) |

---

## 1. Conventions

| Topic | Convention |
|---|---|
| Database | **PostgreSQL 18+**, database `jamii_air`, schema `public`. |
| Extensions | `citext` (case-insensitive username/email), `pg_trgm` (search). |
| Primary keys | **UUIDv7** generated **by the database** (`DEFAULT uuidv7()`, native in PostgreSQL 18). Required because rows are inserted by stored procedures, not by Prisma. Time-ordered → append-friendly indexes. |
| Naming | Tables, columns and enum types `snake_case` (Prisma `@@map`/`@map`); Prisma models `PascalCase`; API JSON `camelCase`. |
| Time | `TIMESTAMPTZ` (UTC). `created_at` on every table; `updated_at` maintained by trigger `fn__touch_updated_at` (Prisma's client-side `@updatedAt` is not used because Prisma doesn't write). |
| Writes | **Only via stored procedures** (§6). The runtime role has no INSERT/UPDATE/DELETE privileges (§9). |
| Deletes | User content soft-deleted (`deleted_at` / status) and purged after the retention window (§11). Join tables hard-deleted. |
| Integrity | Foreign keys, unique and `CHECK` constraints in the database. |
| Counters | Denormalised counters updated inside the same stored procedure as the source row; nightly reconciliation. |
| Binaries | Never in PostgreSQL — only object keys. |

## 2. Entity-relationship diagram

```mermaid
erDiagram
    users ||--o{ refresh_tokens : has
    users ||--o{ password_reset_codes : has
    users ||--o{ device_push_tokens : registers
    users ||--o{ media_assets : uploads
    users |o--o| media_assets : avatar
    users ||--o{ posts : authors
    users ||--o{ comments : writes
    users ||--o{ likes : gives
    users ||--o{ follows : "follower / following"
    users ||--o{ blocks : "blocker / blocked"
    users ||--o{ notifications : receives
    users ||--o{ reports : "files / is reported"
    invite_codes ||--o{ users : "used by"
    media_assets ||--o{ media_variants : sizes
    posts ||--|{ post_media : contains
    media_assets ||--o| post_media : "attached as"
    posts ||--o{ comments : has
    posts ||--o{ likes : receives
    users ||--o{ saved_posts : saves
    posts ||--o{ saved_posts : "saved in"
    admin_users ||--o{ admin_sessions : has
    admin_users ||--o{ invite_codes : creates
    admin_users ||--o{ moderation_actions : performs
    admin_users ||--o{ admin_audit_log : performs
    admin_users ||--o{ reports : resolves
    reports ||--o{ moderation_actions : "leads to"
```

## 3. Table summary

| Table | Purpose | Written by |
|---|---|---|
| `users` | App accounts & profiles (18+) | auth, users, social, admin procedures |
| `invite_codes` | Pilot registration gate | `fn_admin_*_invite`, `fn_register_user` |
| `refresh_tokens` | Mobile sessions (rotating) | auth procedures |
| `password_reset_codes` | Reset OTPs | auth procedures |
| `device_push_tokens` | Expo push tokens per installation | notification procedures |
| `follows` · `blocks` | Social graph | social procedures |
| `follow_requests` | Pending requests to follow a private account (BR-PR-07); accepting moves the row into `follows` | `fn_follow_user`, `fn_accept_follow_request`, `fn_decline_follow_request`, `fn_unfollow_user`, `fn_update_profile`, `fn_block_user` |
| `media_assets` · `media_variants` | Uploads and sized derivatives | media procedures |
| `posts` · `post_media` | Posts (1–10 photos, or one video; reel in R2) and their ordered media | post procedures |
| `likes` · `comments` | Engagement; a comment with `parent_id` is a reply (one level) | engagement procedures |
| `saved_posts` | A user's saved posts (BR-FD-13); only they see them, no counter | engagement and feed procedures |
| `hashtags` · `post_hashtags` | Tags parsed from captions, and which posts carry them | `fn__sync_post_hashtags` (from `fn_create_post`, `fn_update_post_caption`) |
| `notifications` | Activity feed | engagement/social procedures |
| `reports` | User reports | `fn_submit_report`, admin procedures |
| `moderation_actions` | Audit of content/user moderation | admin procedures |
| `admin_users` · `admin_sessions` | Admin portal accounts & sessions (separate from users) | admin auth procedures |
| `admin_audit_log` | Audit of admin logins, admin management, invites | admin procedures |
| `idempotency_keys` | Retry-safe POSTs | `fn_create_post`, `fn_add_comment` |
| `pending_object_deletions` | Object-storage keys/prefixes the worker must delete | delete & purge procedures |
| `daily_metrics` | Pre-computed KPIs for the admin dashboard | `fn_maint_compute_daily_metrics` |

## 4. Prisma schema

> Prisma owns the table definitions and migrations. Things Prisma cannot express — `CHECK` constraints, partial and trigram indexes, triggers, stored procedures, grants — are added as raw SQL in the same migrations (§5–§9).

```prisma
// backend/prisma/schema.prisma

generator client {
  provider        = "prisma-client"            // ESM-native client (backend is "type": "module")
  output          = "../src/generated/prisma"
  previewFeatures = ["postgresqlExtensions", "typedSql"]
}

datasource db {
  provider   = "postgresql"
  extensions = [citext, pg_trgm]
  // URL from DATABASE_URL (runtime role jamii_app); migrations use the owner role (jamii_owner)
}

// ───────────── Enums ─────────────

enum UserStatus           { ACTIVE SUSPENDED PENDING_DELETION                       @@map("user_status") }
enum MediaKind            { IMAGE VIDEO                                              @@map("media_kind") }
enum MediaPurpose         { POST AVATAR                                              @@map("media_purpose") }
enum MediaStatus          { PENDING_UPLOAD UPLOADED PROCESSING READY FAILED DELETED  @@map("media_status") }
enum MediaVariantType     { THUMB FEED AVATAR_S AVATAR_M POSTER VIDEO_720 /* HLS_* in R2 */ @@map("media_variant_type") }
enum PostType             { PHOTO VIDEO /* PHOTO = 1–10 photos; REEL in R2 */        @@map("post_type") }
enum PostStatus           { PROCESSING PUBLISHED FAILED HIDDEN DELETED               @@map("post_status") }
enum NotificationType     { FOLLOW LIKE COMMENT REPLY                                @@map("notification_type") }
enum ReportTargetType     { USER POST COMMENT                                        @@map("report_target_type") }
enum ReportReason         { SPAM NUDITY HARASSMENT HATE VIOLENCE FALSE_INFORMATION OTHER @@map("report_reason") }
enum ReportStatus         { OPEN REVIEWING RESOLVED DISMISSED                        @@map("report_status") }
enum ModerationActionType {
  HIDE_POST UNHIDE_POST HIDE_COMMENT UNHIDE_COMMENT
  SUSPEND_USER REINSTATE_USER REVOKE_USER_SESSIONS
  RESOLVE_REPORT DISMISS_REPORT
  @@map("moderation_action_type")
}
enum AdminRole            { SUPER_ADMIN MODERATOR                                    @@map("admin_role") }
enum AdminStatus          { ACTIVE DISABLED                                          @@map("admin_status") }
enum Platform             { ANDROID IOS                                              @@map("platform") }

// (Prisma requires one enum value per line; shown compacted here for readability.)

// ───────────── App identity ─────────────

model User {
  id                  String     @id @default(dbgenerated("uuidv7()")) @db.Uuid
  username            String     @unique @db.Citext
  email               String     @unique @db.Citext
  passwordHash        String     @map("password_hash")
  dateOfBirth         DateTime   @map("date_of_birth") @db.Date        // 18+ enforced (§5)
  displayName         String?    @map("display_name") @db.VarChar(50)
  bio                 String?    @db.VarChar(160)
  avatarMediaId       String?    @unique @map("avatar_media_id") @db.Uuid
  status              UserStatus @default(ACTIVE)
  locale              String     @default("en") @db.VarChar(10)
  inviteCodeId        String?    @map("invite_code_id") @db.Uuid
  postCount           Int        @default(0) @map("post_count")
  followerCount       Int        @default(0) @map("follower_count")
  followingCount      Int        @default(0) @map("following_count")
  termsAcceptedAt     DateTime   @map("terms_accepted_at") @db.Timestamptz
  passwordChangedAt   DateTime?  @map("password_changed_at") @db.Timestamptz
  suspendedAt         DateTime?  @map("suspended_at") @db.Timestamptz
  deletionRequestedAt DateTime?  @map("deletion_requested_at") @db.Timestamptz
  lastActiveAt        DateTime?  @map("last_active_at") @db.Timestamptz
  createdAt           DateTime   @default(now()) @map("created_at") @db.Timestamptz
  updatedAt           DateTime   @default(now()) @map("updated_at") @db.Timestamptz

  avatar        MediaAsset?  @relation("UserAvatar", fields: [avatarMediaId], references: [id], onDelete: SetNull)
  inviteCode    InviteCode?  @relation(fields: [inviteCodeId], references: [id], onDelete: SetNull)
  mediaAssets   MediaAsset[] @relation("MediaOwner")
  posts         Post[]
  comments      Comment[]
  likes         Like[]
  following     Follow[]     @relation("Follower")
  followers     Follow[]     @relation("Following")
  blocking      Block[]      @relation("Blocker")
  blockedBy     Block[]      @relation("Blocked")
  notifications Notification[] @relation("NotificationRecipient")
  actedNotifs   Notification[] @relation("NotificationActor")
  refreshTokens RefreshToken[]
  resetCodes    PasswordResetCode[]
  devices       DevicePushToken[]
  reportsFiled  Report[]     @relation("Reporter")
  reportsAgainst Report[]    @relation("ReportedUser")
  modTargeted   ModerationAction[]

  @@index([status])
  @@map("users")
}

model InviteCode {
  id               String    @id @default(dbgenerated("uuidv7()")) @db.Uuid
  code             String    @unique @db.VarChar(32)
  createdByAdminId String?   @map("created_by_admin_id") @db.Uuid
  maxUses          Int       @default(1) @map("max_uses")
  useCount         Int       @default(0) @map("use_count")
  expiresAt        DateTime? @map("expires_at") @db.Timestamptz
  revokedAt        DateTime? @map("revoked_at") @db.Timestamptz
  createdAt        DateTime  @default(now()) @map("created_at") @db.Timestamptz

  createdBy AdminUser? @relation(fields: [createdByAdminId], references: [id], onDelete: SetNull)
  usedBy    User[]

  @@map("invite_codes")
}

model RefreshToken {
  id           String    @id @default(dbgenerated("uuidv7()")) @db.Uuid
  userId       String    @map("user_id") @db.Uuid
  familyId     String    @map("family_id") @db.Uuid
  tokenHash    String    @unique @map("token_hash") @db.Char(64)
  userAgent    String?   @map("user_agent") @db.VarChar(255)
  expiresAt    DateTime  @map("expires_at") @db.Timestamptz
  revokedAt    DateTime? @map("revoked_at") @db.Timestamptz
  replacedById String?   @map("replaced_by_id") @db.Uuid
  lastUsedAt   DateTime? @map("last_used_at") @db.Timestamptz
  createdAt    DateTime  @default(now()) @map("created_at") @db.Timestamptz

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@index([familyId])
  @@index([expiresAt])
  @@map("refresh_tokens")
}

model PasswordResetCode {
  id        String    @id @default(dbgenerated("uuidv7()")) @db.Uuid
  userId    String    @map("user_id") @db.Uuid
  codeHash  String    @map("code_hash") @db.Char(64)
  attempts  Int       @default(0)
  expiresAt DateTime  @map("expires_at") @db.Timestamptz
  usedAt    DateTime? @map("used_at") @db.Timestamptz
  createdAt DateTime  @default(now()) @map("created_at") @db.Timestamptz

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, createdAt(sort: Desc)])
  @@map("password_reset_codes")
}

model DevicePushToken {
  installationId String    @id @map("installation_id") @db.VarChar(64)
  userId         String    @map("user_id") @db.Uuid
  expoPushToken  String    @map("expo_push_token") @db.VarChar(255)
  platform       Platform
  appVersion     String?   @map("app_version") @db.VarChar(20)
  locale         String?   @db.VarChar(10)
  lastSeenAt     DateTime  @default(now()) @map("last_seen_at") @db.Timestamptz
  createdAt      DateTime  @default(now()) @map("created_at") @db.Timestamptz

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@map("device_push_tokens")
}

// ───────────── Social graph ─────────────

model Follow {
  followerId  String   @map("follower_id") @db.Uuid
  followingId String   @map("following_id") @db.Uuid
  createdAt   DateTime @default(now()) @map("created_at") @db.Timestamptz

  follower  User @relation("Follower",  fields: [followerId],  references: [id], onDelete: Cascade)
  following User @relation("Following", fields: [followingId], references: [id], onDelete: Cascade)

  @@id([followerId, followingId])
  @@index([followingId, createdAt(sort: Desc)])
  @@map("follows")
}

model Block {
  blockerId String   @map("blocker_id") @db.Uuid
  blockedId String   @map("blocked_id") @db.Uuid
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz

  blocker User @relation("Blocker", fields: [blockerId], references: [id], onDelete: Cascade)
  blocked User @relation("Blocked", fields: [blockedId], references: [id], onDelete: Cascade)

  @@id([blockerId, blockedId])
  @@index([blockedId])
  @@map("blocks")
}

// ───────────── Media ─────────────

model MediaAsset {
  id            String       @id @default(dbgenerated("uuidv7()")) @db.Uuid
  ownerId       String       @map("owner_id") @db.Uuid
  kind          MediaKind
  purpose       MediaPurpose
  status        MediaStatus  @default(PENDING_UPLOAD)
  originalKey   String       @unique @map("original_key")
  mimeType      String       @map("mime_type") @db.VarChar(100)
  byteSize      BigInt       @map("byte_size")
  width         Int?
  height        Int?
  durationMs    Int?         @map("duration_ms")          // video only, ≤ 65 000 (CHECK)
  blurhash      String?      @db.VarChar(64)
  failureReason String?      @map("failure_reason") @db.VarChar(255)
  processedAt   DateTime?    @map("processed_at") @db.Timestamptz
  createdAt     DateTime     @default(now()) @map("created_at") @db.Timestamptz
  updatedAt     DateTime     @default(now()) @map("updated_at") @db.Timestamptz

  owner     User           @relation("MediaOwner", fields: [ownerId], references: [id], onDelete: Cascade)
  variants  MediaVariant[]
  postMedia PostMedia?
  avatarOf  User?          @relation("UserAvatar")

  @@index([ownerId, createdAt(sort: Desc)])
  @@index([status, updatedAt])
  @@map("media_assets")
}

model MediaVariant {
  id        String           @id @default(dbgenerated("uuidv7()")) @db.Uuid
  mediaId   String           @map("media_id") @db.Uuid
  variant   MediaVariantType
  objectKey String           @unique @map("object_key")
  width     Int
  height    Int
  mimeType  String           @map("mime_type") @db.VarChar(100)
  byteSize  Int              @map("byte_size")
  createdAt DateTime         @default(now()) @map("created_at") @db.Timestamptz

  media MediaAsset @relation(fields: [mediaId], references: [id], onDelete: Cascade)

  @@unique([mediaId, variant])
  @@map("media_variants")
}

// ───────────── Content ─────────────

model Post {
  id           String     @id @default(dbgenerated("uuidv7()")) @db.Uuid
  authorId     String     @map("author_id") @db.Uuid
  type         PostType   @default(PHOTO)
  caption      String?    @db.VarChar(2200)
  status       PostStatus @default(PROCESSING)
  likeCount    Int        @default(0) @map("like_count")
  commentCount Int        @default(0) @map("comment_count")
  publishedAt  DateTime?  @map("published_at") @db.Timestamptz
  hiddenAt     DateTime?  @map("hidden_at") @db.Timestamptz
  deletedAt    DateTime?  @map("deleted_at") @db.Timestamptz
  createdAt    DateTime   @default(now()) @map("created_at") @db.Timestamptz
  updatedAt    DateTime   @default(now()) @map("updated_at") @db.Timestamptz

  author        User           @relation(fields: [authorId], references: [id], onDelete: Cascade)
  media         PostMedia[]
  hashtags      PostHashtag[]
  comments      Comment[]
  likes         Like[]
  notifications Notification[]
  reports       Report[]
  modActions    ModerationAction[]

  @@index([authorId, createdAt(sort: Desc), id(sort: Desc)])   // own grid incl. PROCESSING
  @@index([status, updatedAt])                                   // purge
  @@map("posts")
}

model PostMedia {
  postId   String @map("post_id") @db.Uuid
  mediaId  String @unique @map("media_id") @db.Uuid
  position Int    @default(0) @db.SmallInt

  post  Post       @relation(fields: [postId], references: [id], onDelete: Cascade)
  media MediaAsset @relation(fields: [mediaId], references: [id], onDelete: Cascade)

  @@id([postId, position])
  @@map("post_media")
}

model Like {
  userId    String   @map("user_id") @db.Uuid
  postId    String   @map("post_id") @db.Uuid
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
  post Post @relation(fields: [postId], references: [id], onDelete: Cascade)

  @@id([userId, postId])
  @@index([postId, createdAt(sort: Desc)])
  @@map("likes")
}

model Comment {
  id         String    @id @default(dbgenerated("uuidv7()")) @db.Uuid
  postId     String    @map("post_id") @db.Uuid
  authorId   String    @map("author_id") @db.Uuid
  parentId   String?   @map("parent_id") @db.Uuid     // a reply; always points at a top-level comment
  body       String    @db.VarChar(1000)
  replyCount Int       @default(0) @map("reply_count") // visible replies; 0 on a reply (CHECK)
  hiddenAt   DateTime? @map("hidden_at") @db.Timestamptz
  deletedAt  DateTime? @map("deleted_at") @db.Timestamptz
  createdAt  DateTime  @default(now()) @map("created_at") @db.Timestamptz

  post          Post               @relation(fields: [postId], references: [id], onDelete: Cascade)
  author        User               @relation(fields: [authorId], references: [id], onDelete: Cascade)
  parent        Comment?           @relation("CommentReplies", fields: [parentId], references: [id], onDelete: Cascade)
  replies       Comment[]          @relation("CommentReplies")
  notifications Notification[]
  reports       Report[]
  modActions    ModerationAction[]

  @@index([authorId])
  @@index([parentId, createdAt(sort: Desc), id(sort: Desc)])   // a thread
  @@map("comments")
}

model Hashtag {                    // BR-FD-10: stored lower-case, without '#'; never deleted
  id        String   @id @default(dbgenerated("uuidv7()")) @db.Uuid
  tag       String   @unique @db.Citext
  createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz

  posts PostHashtag[]

  @@map("hashtags")
}

model PostHashtag {                // rewritten from the caption on create and every edit
  postId    String @map("post_id") @db.Uuid
  hashtagId String @map("hashtag_id") @db.Uuid

  post    Post    @relation(fields: [postId], references: [id], onDelete: Cascade)
  hashtag Hashtag @relation(fields: [hashtagId], references: [id], onDelete: Cascade)

  @@id([postId, hashtagId])
  @@index([hashtagId, postId(sort: Desc)])                     // a tag's posts; uuidv7 ids sort by time
  @@map("post_hashtags")
}

model Notification {
  id          String           @id @default(dbgenerated("uuidv7()")) @db.Uuid
  recipientId String           @map("recipient_id") @db.Uuid
  actorId     String           @map("actor_id") @db.Uuid
  type        NotificationType
  postId      String?          @map("post_id") @db.Uuid
  commentId   String?          @map("comment_id") @db.Uuid
  readAt      DateTime?        @map("read_at") @db.Timestamptz
  pushedAt    DateTime?        @map("pushed_at") @db.Timestamptz
  createdAt   DateTime         @default(now()) @map("created_at") @db.Timestamptz

  recipient User     @relation("NotificationRecipient", fields: [recipientId], references: [id], onDelete: Cascade)
  actor     User     @relation("NotificationActor",     fields: [actorId],     references: [id], onDelete: Cascade)
  post      Post?    @relation(fields: [postId],    references: [id], onDelete: Cascade)
  comment   Comment? @relation(fields: [commentId], references: [id], onDelete: Cascade)

  @@index([recipientId, createdAt(sort: Desc), id(sort: Desc)])
  @@map("notifications")
}

// ───────────── Safety & moderation ─────────────

model Report {
  id              String           @id @default(dbgenerated("uuidv7()")) @db.Uuid
  reporterId      String           @map("reporter_id") @db.Uuid
  targetType      ReportTargetType @map("target_type")
  targetPostId    String?          @map("target_post_id") @db.Uuid
  targetCommentId String?          @map("target_comment_id") @db.Uuid
  reportedUserId  String           @map("reported_user_id") @db.Uuid
  reason          ReportReason
  details         String?          @db.VarChar(1000)
  status          ReportStatus     @default(OPEN)
  resolvedById    String?          @map("resolved_by_id") @db.Uuid     // admin_users.id
  resolvedAt      DateTime?        @map("resolved_at") @db.Timestamptz
  createdAt       DateTime         @default(now()) @map("created_at") @db.Timestamptz
  updatedAt       DateTime         @default(now()) @map("updated_at") @db.Timestamptz

  reporter      User       @relation("Reporter",     fields: [reporterId],     references: [id], onDelete: Cascade)
  reportedUser  User       @relation("ReportedUser", fields: [reportedUserId], references: [id], onDelete: Cascade)
  resolvedBy    AdminUser? @relation(fields: [resolvedById], references: [id], onDelete: SetNull)
  targetPost    Post?      @relation(fields: [targetPostId],    references: [id], onDelete: SetNull)
  targetComment Comment?   @relation(fields: [targetCommentId], references: [id], onDelete: SetNull)
  actions       ModerationAction[]

  @@index([status, createdAt])
  @@index([reportedUserId, createdAt(sort: Desc)])
  @@map("reports")
}

model ModerationAction {
  id              String               @id @default(dbgenerated("uuidv7()")) @db.Uuid
  adminId         String               @map("admin_id") @db.Uuid
  action          ModerationActionType
  reportId        String?              @map("report_id") @db.Uuid
  targetUserId    String?              @map("target_user_id") @db.Uuid
  targetPostId    String?              @map("target_post_id") @db.Uuid
  targetCommentId String?              @map("target_comment_id") @db.Uuid
  note            String               @db.VarChar(500)
  createdAt       DateTime             @default(now()) @map("created_at") @db.Timestamptz

  admin         AdminUser @relation(fields: [adminId], references: [id], onDelete: Restrict)
  report        Report?   @relation(fields: [reportId],        references: [id], onDelete: SetNull)
  targetUser    User?     @relation(fields: [targetUserId],    references: [id], onDelete: SetNull)
  targetPost    Post?     @relation(fields: [targetPostId],    references: [id], onDelete: SetNull)
  targetComment Comment?  @relation(fields: [targetCommentId], references: [id], onDelete: SetNull)

  @@index([createdAt(sort: Desc)])
  @@index([targetUserId])
  @@map("moderation_actions")
}

// ───────────── Admin portal ─────────────

model AdminUser {
  id               String      @id @default(dbgenerated("uuidv7()")) @db.Uuid
  email            String      @unique @db.Citext
  displayName      String      @map("display_name") @db.VarChar(80)
  passwordHash     String      @map("password_hash")
  role             AdminRole   @default(MODERATOR)
  status           AdminStatus @default(ACTIVE)
  totpSecretEnc    Bytes?      @map("totp_secret_enc")          // AES-256-GCM ciphertext; key outside DB
  totpEnabledAt    DateTime?   @map("totp_enabled_at") @db.Timestamptz
  failedLoginCount Int         @default(0) @map("failed_login_count")
  lockedAt         DateTime?   @map("locked_at") @db.Timestamptz
  lastLoginAt      DateTime?   @map("last_login_at") @db.Timestamptz
  createdById      String?     @map("created_by_id") @db.Uuid
  createdAt        DateTime    @default(now()) @map("created_at") @db.Timestamptz
  updatedAt        DateTime    @default(now()) @map("updated_at") @db.Timestamptz

  createdBy   AdminUser?  @relation("AdminCreatedBy", fields: [createdById], references: [id], onDelete: SetNull)
  created     AdminUser[] @relation("AdminCreatedBy")
  sessions    AdminSession[]
  invites     InviteCode[]
  modActions  ModerationAction[]
  auditLog    AdminAuditLog[]
  resolved    Report[]

  @@map("admin_users")
}

model AdminSession {
  id             String    @id @default(dbgenerated("uuidv7()")) @db.Uuid
  adminId        String    @map("admin_id") @db.Uuid
  familyId       String    @map("family_id") @db.Uuid
  tokenHash      String    @unique @map("token_hash") @db.Char(64)
  userAgent      String?   @map("user_agent") @db.VarChar(255)
  idleExpiresAt  DateTime  @map("idle_expires_at") @db.Timestamptz      // now() + 60 min, extended on use
  absoluteExpiresAt DateTime @map("absolute_expires_at") @db.Timestamptz // login + 12 h
  revokedAt      DateTime? @map("revoked_at") @db.Timestamptz
  replacedById   String?   @map("replaced_by_id") @db.Uuid
  createdAt      DateTime  @default(now()) @map("created_at") @db.Timestamptz

  admin AdminUser @relation(fields: [adminId], references: [id], onDelete: Cascade)

  @@index([adminId])
  @@index([familyId])
  @@map("admin_sessions")
}

model AdminAuditLog {
  id         String   @id @default(dbgenerated("uuidv7()")) @db.Uuid
  adminId    String?  @map("admin_id") @db.Uuid               // null for failed login of unknown email
  action     String   @db.VarChar(50)                        // LOGIN_SUCCESS, LOGIN_FAILED, TOTP_ENABLED, ADMIN_CREATED, …
  targetType String?  @map("target_type") @db.VarChar(30)
  targetId   String?  @map("target_id") @db.Uuid
  details    Json?
  createdAt  DateTime @default(now()) @map("created_at") @db.Timestamptz

  admin AdminUser? @relation(fields: [adminId], references: [id], onDelete: SetNull)

  @@index([createdAt(sort: Desc)])
  @@index([adminId, createdAt(sort: Desc)])
  @@map("admin_audit_log")
}

// ───────────── Platform ─────────────

model IdempotencyKey {
  userId         String   @map("user_id") @db.Uuid
  key            String   @db.VarChar(64)
  route          String   @db.VarChar(100)
  requestHash    String   @map("request_hash") @db.Char(64)
  responseBody   Json     @map("response_body")
  createdAt      DateTime @default(now()) @map("created_at") @db.Timestamptz

  @@id([userId, key])
  @@index([createdAt])
  @@map("idempotency_keys")
}

model PendingObjectDeletion {
  id        String    @id @default(dbgenerated("uuidv7()")) @db.Uuid
  objectKey String    @map("object_key")                     // exact key, or prefix ending in '/'
  isPrefix  Boolean   @default(false) @map("is_prefix")
  claimedAt DateTime? @map("claimed_at") @db.Timestamptz
  doneAt    DateTime? @map("done_at") @db.Timestamptz
  createdAt DateTime  @default(now()) @map("created_at") @db.Timestamptz

  @@index([doneAt, createdAt])
  @@map("pending_object_deletions")
}

model DailyMetric {
  day    DateTime @db.Date
  metric String   @db.VarChar(50)
  value  Decimal  @db.Decimal(14, 4)

  @@id([day, metric])
  @@map("daily_metrics")
}
```

## 5. Constraints, indexes & triggers (raw SQL in migrations)

```sql
-- 5.1 CHECK constraints
-- Letter case is kept for display; uniqueness ignores it (citext).
ALTER TABLE users ADD CONSTRAINT users_username_format CHECK (username::text ~ '^[A-Za-z0-9._]{3,30}$');
ALTER TABLE users ADD CONSTRAINT users_min_age_18
  CHECK (date_of_birth <= ((created_at AT TIME ZONE 'UTC')::date - INTERVAL '18 years'));
ALTER TABLE users ADD CONSTRAINT users_counts_nonneg
  CHECK (post_count >= 0 AND follower_count >= 0 AND following_count >= 0);
ALTER TABLE follows ADD CONSTRAINT follows_no_self CHECK (follower_id <> following_id);
ALTER TABLE blocks  ADD CONSTRAINT blocks_no_self  CHECK (blocker_id  <> blocked_id);
ALTER TABLE posts   ADD CONSTRAINT posts_counts_nonneg CHECK (like_count >= 0 AND comment_count >= 0);
ALTER TABLE post_media ADD CONSTRAINT post_media_position CHECK (position BETWEEN 0 AND 9);  -- 10-photo carousel
-- MD-01 per kind (migration r1_video_replies_hashtags); kind::text, see §18.
ALTER TABLE media_assets ADD CONSTRAINT media_assets_mime CHECK (CASE kind::text
  WHEN 'IMAGE' THEN mime_type IN ('image/jpeg','image/png','image/heic','image/heif','image/webp')
  WHEN 'VIDEO' THEN mime_type IN ('video/mp4','video/quicktime') ELSE false END);
ALTER TABLE media_assets ADD CONSTRAINT media_assets_byte_size CHECK (
  byte_size BETWEEN 1 AND CASE kind::text WHEN 'VIDEO' THEN 157286400 ELSE 15728640 END);
ALTER TABLE media_assets ADD CONSTRAINT media_assets_duration CHECK (
  duration_ms IS NULL OR (kind::text = 'VIDEO' AND duration_ms BETWEEN 1 AND 65000));
ALTER TABLE media_assets ADD CONSTRAINT media_assets_video_is_post CHECK (kind::text <> 'VIDEO' OR purpose::text = 'POST');
-- Replies are one level deep (BR-FD-09).
ALTER TABLE comments ADD CONSTRAINT comments_replies_are_flat CHECK (parent_id IS NULL OR reply_count = 0);
ALTER TABLE comments ADD CONSTRAINT comments_parent_not_self  CHECK (parent_id IS DISTINCT FROM id);
ALTER TABLE hashtags ADD CONSTRAINT hashtags_tag_format CHECK (tag ~ '^[[:alnum:]_]{1,64}$');
ALTER TABLE invite_codes ADD CONSTRAINT invite_uses CHECK (use_count >= 0 AND use_count <= max_uses);
ALTER TABLE notifications ADD CONSTRAINT notifications_no_self CHECK (recipient_id <> actor_id);
ALTER TABLE notifications ADD CONSTRAINT notifications_target CHECK (
  (type = 'FOLLOW'  AND post_id IS NULL) OR
  (type = 'LIKE'    AND post_id IS NOT NULL) OR
  (type = 'COMMENT' AND post_id IS NOT NULL AND comment_id IS NOT NULL) OR
  (type = 'REPLY'   AND post_id IS NOT NULL AND comment_id IS NOT NULL));  -- comment_id = the reply
ALTER TABLE reports ADD CONSTRAINT reports_target CHECK (
  (target_type = 'USER'    AND target_post_id IS NULL AND target_comment_id IS NULL) OR
  (target_type = 'POST'    AND target_comment_id IS NULL) OR
  (target_type = 'COMMENT' AND target_post_id IS NULL));
ALTER TABLE moderation_actions ADD CONSTRAINT moderation_note_len CHECK (length(btrim(note)) >= 3);
-- Also in the migrations (Phase 1): users.locale IN ('en','sw'); password hashes must be Argon2id
-- ('$argon2id$%', users and admin_users); token, reset-code and request hashes must be 64 hex
-- characters (SR-05: plaintext can never be stored); status / timestamp consistency on users,
-- posts and reports; media type and size limits (MD-01) and the object-key layout (§10) on
-- media_assets; invite max_uses 1–1000 and code format; admin_sessions idle ≤ absolute expiry.

-- 5.2 Partial indexes (hot paths)
CREATE INDEX posts_published_author_created_idx
  ON posts (author_id, created_at DESC, id DESC) WHERE status = 'PUBLISHED';
CREATE INDEX comments_visible_post_created_idx
  ON comments (post_id, created_at, id) WHERE deleted_at IS NULL AND hidden_at IS NULL;
CREATE INDEX notifications_unread_idx ON notifications (recipient_id) WHERE read_at IS NULL;
CREATE INDEX reports_open_idx ON reports (created_at, id) WHERE status IN ('OPEN', 'REVIEWING');
-- One open report per reporter and target (fn_submit_report returns the existing one).
CREATE UNIQUE INDEX reports_open_dedupe ON reports
  (reporter_id, target_type, COALESCE(target_post_id, target_comment_id, reported_user_id))
  WHERE status IN ('OPEN', 'REVIEWING');

-- 5.3 Notification de-duplication (used with ON CONFLICT DO NOTHING)
CREATE UNIQUE INDEX notifications_like_dedupe   ON notifications (recipient_id, actor_id, post_id) WHERE type = 'LIKE';
CREATE UNIQUE INDEX notifications_follow_dedupe ON notifications (recipient_id, actor_id)          WHERE type = 'FOLLOW';

-- 5.4 Search (gin_trgm_ops is defined for text, so index text expressions)
CREATE INDEX users_username_trgm_idx     ON users USING gin ((lower(username::text)) gin_trgm_ops);
CREATE INDEX users_display_name_trgm_idx ON users USING gin ((lower(display_name)) gin_trgm_ops);
-- Prefix matches (ranked first) read a btree.
CREATE INDEX users_username_prefix_idx     ON users ((lower(username::text)) text_pattern_ops);
CREATE INDEX users_display_name_prefix_idx ON users ((lower(display_name)) text_pattern_ops);

-- 5.5 updated_at trigger
CREATE OR REPLACE FUNCTION fn__touch_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at := now(); RETURN NEW; END $$;

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['users','media_assets','posts','reports','admin_users'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION fn__touch_updated_at()',
                   t || '_touch_updated_at', t);
  END LOOP;
END $$;
```

## 6. Stored-procedure conventions (summary)

Full rules are in [TRD §6](02-technical-requirements-document.md). In short:

1. **Functions** (`CREATE FUNCTION`) for every activity; `fn_<verb>_<noun>`, admin `fn_admin_*`, maintenance `fn_maint_*`, internal helpers `fn__*` (not executable by the app).
   *Why not `CREATE PROCEDURE` for maintenance?* PostgreSQL forbids `COMMIT` inside a procedure that is `SECURITY DEFINER` or has a `SET` clause. Instead, maintenance functions process **one batch per call** and the worker calls them in a loop until they return 0 — same effect, same security model.
2. First parameter is the actor (`p_viewer_id` / `p_admin_id`); data-dependent authorization is checked inside.
3. `SECURITY DEFINER`, `SET search_path = public, pg_temp`, owner `jamii_owner`.
4. `#variable_conflict use_column` at the top of every PL/pgSQL function that `RETURNS TABLE` (output column names would otherwise clash with table columns).
5. Business errors: `RAISE EXCEPTION USING ERRCODE = 'JA<http>', MESSAGE = '<API_CODE>'`.
6. **If a function must both persist something and report failure, it returns an `outcome` column instead of raising** — raising rolls back the whole transaction (e.g. refresh-token reuse must keep the family revocation).
7. Keyset pagination: a missing cursor becomes the sentinel `('infinity', 'ffffffff-ffff-ffff-ffff-ffffffffffff')` so one index-friendly predicate `(created_at, id) < (cursor)` serves every page.
8. External side effects (push, email, S3, image processing) happen in Node **after** the function returns; functions return the IDs needed.

### 6.1 Error codes raised by procedures

| SQLSTATE | Message (API `error.code`) |
|---|---|
| `JA400` | `INVITE_INVALID`, `INVALID_CURSOR`, `MEDIA_NOT_ATTACHABLE`, `CAPTION_TOO_LONG`, `INVALID_VARIANT_KEY` (worker) |
| `JA401` | `ACCOUNT_NOT_ACTIVE` |
| `JA403` | `ACCOUNT_SUSPENDED`, `NOT_OWNER`, `BLOCKED`, `ADMIN_FORBIDDEN` |
| `JA404` | `USER_NOT_FOUND`, `FOLLOW_REQUEST_NOT_FOUND`, `POST_NOT_FOUND`, `COMMENT_NOT_FOUND`, `MEDIA_NOT_FOUND`, `REPORT_NOT_FOUND`, `INVITE_NOT_FOUND`, `ADMIN_NOT_FOUND` |
| `JA409` | `USERNAME_TAKEN`, `EMAIL_TAKEN` (users and admins), `IDEMPOTENCY_KEY_REUSED`, `REPORT_ALREADY_HANDLED`, `INVALID_STATE` |
| `JA422` | `UNDER_MINIMUM_AGE`, `NOTE_REQUIRED`, `CANNOT_FOLLOW_SELF`, `CANNOT_BLOCK_SELF`, `CANNOT_REPORT_SELF` |

## 7. Stored-procedure catalogue (R1)

`viewer` = `p_viewer_id uuid`; `cursor` = `p_cursor_time timestamptz, p_cursor_id uuid, p_limit int`. **R** = read (`STABLE`), **W** = write (`VOLATILE`).

### 7.1 Internal helpers (not granted to `jamii_app`)

| Function | Purpose |
|---|---|
| `fn__assert_active_user(user_id)` | Raises `JA401 ACCOUNT_NOT_ACTIVE` / `JA403 ACCOUNT_SUSPENDED`. |
| `fn__is_blocked_either_way(a, b) → boolean` | Block check in both directions. |
| `fn__assert_admin(admin_id, roles admin_role[])` | Admin exists, ACTIVE, has one of the roles; else `JA403 ADMIN_FORBIDDEN`. |
| `fn__cursor(time, id, limit) → (cursor_time, cursor_id, page_limit)` | Applies the sentinel for a missing cursor; clamps the page size to 1–50 (default 20) and adds 1. |
| `fn__sync_post_hashtags(post_id, caption)` | Rewrites a post's `post_hashtags` from its caption (BR-FD-10): lower-cased, ≤ 30, tag rows created on demand. |
| `fn__resolve_profile(viewer, username) → (target_id, blocked_by_me)` | Profile lookup for reads: `JA404` if unknown, not ACTIVE, or the target blocked the viewer. |
| `fn__assert_post_visible(viewer, post_id) → author_id` | PUBLISHED, author ACTIVE, no block either way; else `JA404 POST_NOT_FOUND`. |
| `fn__queue_media_deletion(media_ids)` | Media → DELETED and their object prefixes into `pending_object_deletions`. |
| `fn__admin_audit(…)` · `fn__require_note(note)` · `fn__close_report(report_id, admin_id)` | Admin audit row; `JA422 NOTE_REQUIRED`; resolve the report an action was taken from. |
| `fn__touch_updated_at()` | Trigger (§5.5). |

### 7.2 Auth & account

| Function | R/W | Returns | Notes |
|---|---|---|---|
| `fn_register_user(email, username, password_hash, date_of_birth, invite_code, locale, require_invite, refresh_hash, refresh_expires_at, user_agent)` | W | `user_id, family_id` | Age ≥ 18, invite consumption, unique checks, first session — all in one transaction. |
| `fn_get_login_candidate(identifier)` | R | `user_id, password_hash, status, deletion_requested_at` | Node verifies Argon2id. Returns no row for unknown identifier. |
| `fn_create_session(user_id, refresh_hash, expires_at, user_agent, cancel_deletion)` | W | `family_id` | Optionally cancels a pending deletion; updates `last_active_at`. |
| `fn_rotate_refresh_token(old_hash, new_hash, new_expires_at)` | W | `outcome, user_id, family_id` | `outcome ∈ OK, INVALID, EXPIRED, REUSE_DETECTED, NOT_ACTIVE` (§8.2). |
| `fn_revoke_session(refresh_hash, installation_id)` | W | `revoked` | Also removes the device push token. |
| `fn_create_password_reset(email, code_hash, expires_at)` | W | `user_id, email, locale` (0 rows if unknown) | Node sends email only if a row is returned; API always answers the same. |
| `fn_reset_password(email, code_hash, new_password_hash)` | W | `outcome` | Max 5 attempts; revokes all sessions on success. |
| `fn_change_password(viewer, new_password_hash, keep_family_id, keep_installation_id)` | W | `revoked_sessions` | Node checked the current password; every other session and push token ends (§17). |
| `fn_update_profile(viewer, patch jsonb)` | W | profile row | Only keys present in `patch` change. The avatar must be the viewer's own media with purpose AVATAR that has not failed; a just-uploaded one is marked UPLOADED and the API enqueues its processing (a no-op if already READY). The replaced avatar is queued for deletion. |
| `fn_request_account_deletion(viewer)` | W | `deletion_due_at` | Password checked in Node first; revokes sessions and device tokens. |

### 7.3 Users & social graph

| Function | R/W | Returns |
|---|---|---|
| `fn_get_profile(viewer, username)` | R | profile + `is_following`, `is_blocked_by_me`, avatar keys (404 if blocked either way or not ACTIVE); `is_private`, `can_see_content`, `follow_requested`, `follow_request_count` (own only) |
| `fn_search_users(viewer, q, limit)` | R | id, username, display_name, avatar key, `is_following`, `follow_requested` |
| `fn_get_followers(viewer, username, cursor)` · `fn_get_following(…)` | R | user rows + `is_following`, `follow_requested`; empty for a private account the viewer does not follow |
| `fn_follow_user(viewer, target_id)` | W | `following, requested, follower_count, notification_id` — a private target gets a request (`requested`) and a FOLLOW_REQUEST notification |
| `fn_unfollow_user(viewer, target_id)` | W | `following, requested, follower_count` — also cancels a pending request |
| `fn_get_follow_requests(viewer, cursor)` | R | requesters, newest first, + `is_following` |
| `fn_accept_follow_request(viewer, requester_id)` | W | `follower_count, notification_id` (FOLLOW_ACCEPTED for the requester) |
| `fn_decline_follow_request(viewer, requester_id)` | W | `declined` |
| `fn_remove_follower(viewer, follower_id)` | W | `follower_count` |
| `fn_block_user(viewer, target_id)` | W | `blocked` — removes follows and follow requests both ways + counters |
| `fn_unblock_user(viewer, target_id)` | W | `blocked` |
| `fn_get_blocked_users(viewer, cursor)` | R | user rows |

### 7.4 Media & posts

| Function | R/W | Returns |
|---|---|---|
| `fn_create_upload_intent(viewer, kind, purpose, mime_type, byte_size)` | W | `media_id, original_key` (key built in SQL: `users/{viewer}/media/{id}/original`) |
| `fn_create_post(viewer, media_ids uuid[], caption, idempotency_key, request_hash)` | W | post row incl. `type` + `media_to_process uuid[]`, `replayed boolean`. 1–10 photos or one video (`MEDIA_KINDS_MIXED`); syncs hashtags |
| `fn_complete_media_processing(media_id, width, height, blurhash, variants jsonb, duration_ms = NULL)` | W | `post_id, post_published boolean, author_id`; publishes when **every** item is READY |
| `fn_fail_media_processing(media_id, reason)` | W | `post_id, author_id` |
| `fn_get_post(viewer, post_id)` | R | feed-item shape (incl. `saved_by_me`) |
| `fn_update_post_caption(viewer, post_id, caption)` | W | post row; re-syncs hashtags |
| `fn_delete_post(viewer, post_id)` | W | `deleted` — queues object deletion rows |
| `fn_get_home_feed(viewer, cursor)` | R | feed items incl. `type`, `status`, `saved_by_me` (§8.1); also the viewer's **own PROCESSING** posts (BR-FD-12) |
| `fn_get_profile_posts(viewer, username, cursor)` | R | id, status, type, thumb key, media_count, created_at (own grid: also PROCESSING, FAILED, HIDDEN) |
| `fn_get_hashtag_posts(viewer, tag, cursor)` | R | grid tiles for one tag + `tag`, `post_count`; not limited to follows; `TAG_INVALID` |
| `fn_get_saved_posts(viewer, cursor)` | R | the viewer's own saved posts as grid tiles + `saved_at`, most recently saved first; only those still visible (§21) |

### 7.5 Engagement & notifications

| Function | R/W | Returns |
|---|---|---|
| `fn_like_post(viewer, post_id)` · `fn_unlike_post(…)` | W | `liked, like_count, notification_id` |
| `fn_save_post(viewer, post_id)` · `fn_unsave_post(…)` | W | `saved`; save needs a visible post (JA404), unsave never checks (§21) |
| `fn_add_comment(viewer, post_id, body, parent_id, idempotency_key, request_hash)` | W | comment row + `parent_id`, `parent_reply_count`, `notification_id` (COMMENT or REPLY), `replayed`. A reply to a reply is re-pointed at its parent |
| `fn_delete_comment(viewer, comment_id)` | W | `deleted`, `comment_count`, `parent_reply_count`; a top-level comment takes its thread |
| `fn_get_post_comments(viewer, post_id, cursor)` | R | **top-level** comment rows with author and `reply_count` |
| `fn_get_comment_replies(viewer, comment_id, cursor)` | R | a thread, **oldest first**, keyset on the uuidv7 id alone (the API cursor is ms, `created_at` is µs) |
| `fn_get_notifications(viewer, cursor)` | R | rows with actor + post thumb |
| `fn_get_unread_count(viewer)` | R | `count` (capped at 100) |
| `fn_mark_notifications_read(viewer, ids uuid[], mark_all boolean)` | W | `updated` |
| `fn_get_push_payload(notification_id)` | R | recipient tokens, locale, actor username, type, post_id (worker) |
| `fn_mark_notification_pushed(notification_id)` · `fn_delete_device_tokens(tokens text[])` | W | worker bookkeeping |
| `fn_upsert_device_token(viewer, installation_id, token, platform, app_version, locale)` · `fn_remove_device_token(viewer, installation_id)` | W | — |
| `fn_submit_report(viewer, target_type, target_id, reason, details)` | W | `report_id` (duplicate open report by same reporter → returns existing id) |

### 7.6 Admin portal

| Function | R/W | Roles |
|---|---|---|
| `fn_admin_get_login_candidate(email)` · `fn_admin_record_login(admin_id, success, user_agent)` | R / W | — (locks after 10 failures; audit-logged) |
| `fn_admin_enable_totp(admin_id, secret_enc)` | W | self |
| `fn_admin_create_session(admin_id, hash, idle_exp, abs_exp, ua)` · `fn_admin_rotate_session(old, new, idle_exp)` · `fn_admin_revoke_session(hash)` | W | — |
| `fn_admin_dashboard(admin_id, from, to)` | R | any |
| `fn_admin_list_reports(admin_id, status[], type, cursor)` · `fn_admin_get_report(admin_id, report_id)` | R / W* | any (*opening moves OPEN → REVIEWING) |
| `fn_admin_update_report(admin_id, report_id, status, note)` | W | any |
| `fn_admin_search_users(admin_id, q, status, cursor)` · `fn_admin_get_user(admin_id, user_id)` | R | any |
| `fn_admin_suspend_user(admin_id, user_id, note, report_id)` · `fn_admin_reinstate_user(…)` · `fn_admin_revoke_user_sessions(…)` | W | any |
| `fn_admin_get_post(admin_id, post_id)` · `fn_admin_set_post_hidden(admin_id, post_id, hidden, note, report_id)` · `fn_admin_set_comment_hidden(…)` | R / W | any |
| `fn_admin_list_invites` · `fn_admin_create_invite(admin_id, max_uses, expires_at)` · `fn_admin_revoke_invite` | R / W | any |
| `fn_admin_list_audit(admin_id, filter_admin, action, cursor, limit, target_id, from, to)` | R | any |
| `fn_admin_list_admins` · `fn_admin_create_admin` · `fn_admin_update_admin(role, status)` · `fn_admin_reset_admin_totp` | R / W | SUPER_ADMIN |
| `fn_admin_set_user_password(admin_id, user_id, hash, note)` · `fn_admin_set_admin_password(admin_id, target_id, hash, note)` | W | SUPER_ADMIN (§31; the API calls them only where `ADMIN_SET_PASSWORDS` is on) |
| `fn_admin_bootstrap_super_admin(email, display_name, hash)` | W | — (only while `admin_users` is empty; a deployment step) |
| `fn_admin_change_password(admin_id, hash)` | W | self (ends the admin's sessions) |

### 7.7 Maintenance (worker, called in a loop until `0`)

| Function | Schedule | Does |
|---|---|---|
| `fn_maint_cleanup_upload_intents(batch)` | hourly | PENDING_UPLOAD > 24 h → DELETED + object deletion rows |
| `fn_maint_requeue_stuck_media(batch)` | every 10 min | returns media UPLOADED/PROCESSING > 10 min for re-enqueue; fails media stuck > 24 h |
| `fn_maint_claim_object_deletions(batch)` · `fn_maint_complete_object_deletions(ids)` | every 5 min | worker deletes from S3 between the two calls |
| `fn_maint_purge_deleted_content(batch)` | daily 03:00 | hard-delete posts/comments soft-deleted > 30 days |
| `fn_maint_purge_deleted_accounts(batch)` | daily 03:30 | users PENDING_DELETION > 30 days: fix counters, queue prefix deletion, delete |
| `fn_maint_purge_expired_tokens(batch)` | daily | refresh/admin sessions/reset codes past retention |
| `fn_maint_purge_idempotency_keys(batch)` · `fn_maint_purge_old_notifications(batch)` | hourly / daily | retention |
| `fn_maint_reconcile_counters(since)` | daily 02:00 | recompute counters for recently changed rows — incl. `comments.reply_count`, and `comment_count` counting a reply only while it and its parent are visible; returns drift count (metric) |
| `fn_maint_compute_daily_metrics(day)` | daily 00:30 | upsert KPIs into `daily_metrics` |

## 8. Reference implementations

These four functions set the pattern every other procedure follows.

### 8.1 `fn_get_home_feed` — complex read, single round trip

```sql
CREATE OR REPLACE FUNCTION fn_get_home_feed(
  p_viewer_id   uuid,
  p_cursor_time timestamptz DEFAULT NULL,
  p_cursor_id   uuid        DEFAULT NULL,
  p_limit       int         DEFAULT 20)
RETURNS TABLE (
  post_id uuid, created_at timestamptz, caption varchar, like_count int, comment_count int,
  liked_by_me boolean, author_id uuid, author_username citext, author_display_name varchar,
  author_avatar_key text, media jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_time  timestamptz := COALESCE(p_cursor_time, 'infinity');
  v_id    uuid        := COALESCE(p_cursor_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff');
  v_limit int         := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50) + 1;   -- +1 ⇒ has next page
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  RETURN QUERY
  WITH authors AS (
    SELECT f.following_id AS id FROM follows f WHERE f.follower_id = p_viewer_id
    UNION ALL
    SELECT p_viewer_id
  ),
  page AS (
    SELECT p.id, p.author_id, p.caption, p.like_count, p.comment_count, p.created_at
    FROM posts p
    JOIN users u ON u.id = p.author_id AND u.status = 'ACTIVE'
    WHERE p.author_id IN (SELECT id FROM authors)
      AND p.status = 'PUBLISHED'
      AND (p.created_at, p.id) < (v_time, v_id)
      AND NOT EXISTS (SELECT 1 FROM blocks b
                      WHERE (b.blocker_id = p_viewer_id AND b.blocked_id = p.author_id)
                         OR (b.blocker_id = p.author_id AND b.blocked_id = p_viewer_id))
    ORDER BY p.created_at DESC, p.id DESC
    LIMIT v_limit
  )
  SELECT pg.id, pg.created_at, pg.caption, pg.like_count, pg.comment_count,
         EXISTS (SELECT 1 FROM likes l WHERE l.user_id = p_viewer_id AND l.post_id = pg.id),
         u.id, u.username, u.display_name, av.object_key,
         m.media
  FROM page pg
  JOIN users u ON u.id = pg.author_id
  LEFT JOIN media_variants av ON av.media_id = u.avatar_media_id AND av.variant = 'AVATAR_S'
  CROSS JOIN LATERAL (
    SELECT jsonb_agg(jsonb_build_object(
             'id', ma.id, 'kind', ma.kind, 'blurhash', ma.blurhash,
             'feedKey', fv.object_key, 'thumbKey', tv.object_key,
             'width', fv.width, 'height', fv.height) ORDER BY pm.position) AS media
    FROM post_media pm
    JOIN media_assets ma ON ma.id = pm.media_id
    LEFT JOIN media_variants fv ON fv.media_id = ma.id AND fv.variant = 'FEED'
    LEFT JOIN media_variants tv ON tv.media_id = ma.id AND tv.variant = 'THUMB'
    WHERE pm.post_id = pg.id
  ) m
  ORDER BY pg.created_at DESC, pg.id DESC;
END $$;
```

NestJS converts object keys to CDN URLs and builds `nextCursor` from the 21st row (if present).

### 8.2 `fn_rotate_refresh_token` — persist *and* report failure

```sql
CREATE OR REPLACE FUNCTION fn_rotate_refresh_token(
  p_old_hash char(64), p_new_hash char(64), p_new_expires_at timestamptz)
RETURNS TABLE (outcome text, user_id uuid, family_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  r        refresh_tokens%ROWTYPE;
  v_status user_status;
  v_new_id uuid;
BEGIN
  SELECT * INTO r FROM refresh_tokens WHERE token_hash = p_old_hash FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'INVALID', NULL::uuid, NULL::uuid; RETURN;
  END IF;

  IF r.revoked_at IS NOT NULL THEN
    -- Reuse of a rotated token ⇒ assume theft: revoke the whole family.
    -- We RETURN (not RAISE) so this revocation is committed.
    UPDATE refresh_tokens SET revoked_at = now()
    WHERE family_id = r.family_id AND revoked_at IS NULL;
    RETURN QUERY SELECT 'REUSE_DETECTED', r.user_id, r.family_id; RETURN;
  END IF;

  IF r.expires_at <= now() THEN
    RETURN QUERY SELECT 'EXPIRED', r.user_id, r.family_id; RETURN;
  END IF;

  SELECT u.status INTO v_status FROM users u WHERE u.id = r.user_id;
  IF v_status <> 'ACTIVE' THEN
    UPDATE refresh_tokens SET revoked_at = now() WHERE family_id = r.family_id AND revoked_at IS NULL;
    RETURN QUERY SELECT 'NOT_ACTIVE', r.user_id, r.family_id; RETURN;
  END IF;

  INSERT INTO refresh_tokens (user_id, family_id, token_hash, user_agent, expires_at)
  VALUES (r.user_id, r.family_id, p_new_hash, r.user_agent, p_new_expires_at)
  RETURNING id INTO v_new_id;

  UPDATE refresh_tokens SET revoked_at = now(), replaced_by_id = v_new_id, last_used_at = now()
  WHERE id = r.id;
  UPDATE users SET last_active_at = now() WHERE id = r.user_id;

  RETURN QUERY SELECT 'OK', r.user_id, r.family_id;
END $$;
```

### 8.3 `fn_like_post` — write with counter + notification

```sql
CREATE OR REPLACE FUNCTION fn_like_post(p_viewer_id uuid, p_post_id uuid)
RETURNS TABLE (liked boolean, like_count int, notification_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_author_id uuid;
  v_rows      int;
  v_count     int;
  v_notif_id  uuid;
BEGIN
  PERFORM fn__assert_active_user(p_viewer_id);

  SELECT p.author_id INTO v_author_id
  FROM posts p JOIN users u ON u.id = p.author_id
  WHERE p.id = p_post_id AND p.status = 'PUBLISHED' AND u.status = 'ACTIVE';

  IF NOT FOUND OR fn__is_blocked_either_way(p_viewer_id, v_author_id) THEN
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'POST_NOT_FOUND';
  END IF;

  INSERT INTO likes (user_id, post_id) VALUES (p_viewer_id, p_post_id) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;

  IF v_rows = 1 THEN
    UPDATE posts SET like_count = like_count + 1 WHERE id = p_post_id
    RETURNING posts.like_count INTO v_count;

    IF v_author_id <> p_viewer_id THEN
      INSERT INTO notifications (recipient_id, actor_id, type, post_id)
      VALUES (v_author_id, p_viewer_id, 'LIKE', p_post_id)
      ON CONFLICT DO NOTHING                      -- dedupe index: like→unlike→like notifies once
      RETURNING id INTO v_notif_id;
    END IF;
  ELSE
    SELECT p.like_count INTO v_count FROM posts p WHERE p.id = p_post_id;   -- already liked: idempotent
  END IF;

  RETURN QUERY SELECT true, v_count, v_notif_id;
END $$;
```

### 8.4 `fn_admin_suspend_user` — admin write with audit

```sql
CREATE OR REPLACE FUNCTION fn_admin_suspend_user(
  p_admin_id uuid, p_user_id uuid, p_note varchar, p_report_id uuid DEFAULT NULL)
RETURNS TABLE (user_id uuid, status user_status)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM fn__assert_admin(p_admin_id, ARRAY['SUPER_ADMIN', 'MODERATOR']::admin_role[]);

  IF p_note IS NULL OR length(btrim(p_note)) < 3 THEN
    RAISE EXCEPTION USING ERRCODE = 'JA422', MESSAGE = 'NOTE_REQUIRED';
  END IF;

  UPDATE users SET status = 'SUSPENDED', suspended_at = now()
  WHERE id = p_user_id AND status = 'ACTIVE';
  IF NOT FOUND THEN
    IF EXISTS (SELECT 1 FROM users WHERE id = p_user_id) THEN
      RAISE EXCEPTION USING ERRCODE = 'JA409', MESSAGE = 'INVALID_STATE';
    END IF;
    RAISE EXCEPTION USING ERRCODE = 'JA404', MESSAGE = 'USER_NOT_FOUND';
  END IF;

  UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = p_user_id AND revoked_at IS NULL;
  DELETE FROM device_push_tokens WHERE user_id = p_user_id;

  INSERT INTO moderation_actions (admin_id, action, report_id, target_user_id, note)
  VALUES (p_admin_id, 'SUSPEND_USER', p_report_id, p_user_id, p_note);

  IF p_report_id IS NOT NULL THEN
    UPDATE reports SET status = 'RESOLVED', resolved_by_id = p_admin_id, resolved_at = now()
    WHERE id = p_report_id AND status IN ('OPEN', 'REVIEWING');
  END IF;

  -- Content is hidden implicitly: every user-facing read filters on users.status = 'ACTIVE'.
  RETURN QUERY SELECT p_user_id, 'SUSPENDED'::user_status;
END $$;
```

## 9. Database roles & grants

| Role | Used by | Privileges |
|---|---|---|
| `jamii_owner` | `prisma migrate deploy` only | Owns schema, tables and functions. |
| `jamii_app` | API and worker at runtime | Column-level `SELECT` on tables needed for Prisma simple reads; `EXECUTE` on `fn_*` (not `fn__*`). **No INSERT/UPDATE/DELETE.** |
| `jamii_readonly` | Engineers for debugging (R1.1) | `SELECT` excluding secret columns. |

```sql
-- prisma/grants.sql, appended to every migration that adds functions (idempotent).
-- Table column grants live in the migration that adds the table (below).
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO jamii_app;
-- Only our fn_* lose PUBLIC EXECUTE: citext / pg_trgm functions keep theirs (jamii_app's simple
-- reads need the citext operators).
ALTER DEFAULT PRIVILEGES FOR ROLE jamii_owner IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- simple Prisma reads — never password_hash, date_of_birth, totp_secret_enc
GRANT SELECT (id, username, email, display_name, bio, avatar_media_id, status, locale,
              post_count, follower_count, following_count, created_at) ON users TO jamii_app;
GRANT SELECT (id, owner_id, kind, purpose, status, width, height, blurhash, failure_reason, created_at)
  ON media_assets TO jamii_app;
GRANT SELECT (duration_ms) ON media_assets TO jamii_app;   -- migration r1_media_duration_grant

DO $$ DECLARE f record; BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig
           FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'public' AND p.proname LIKE 'fn\_%' AND p.proname NOT LIKE 'fn\_\_%'
  LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO jamii_app', f.sig);
  END LOOP;
END $$;
```

Consequence for code: Prisma reads must always use an explicit `select` (a `findUnique` without `select` would request ungranted columns and fail) — which also enforces the "no `SELECT *`" rule.

## 10. Object storage layout

Bucket `jamii-air-media-{env}` in MinIO (private). The nginx media cache ("CDN") serves only variant keys.

```text
users/{userId}/media/{mediaId}/original          ← private; client PUT target; versioning on
users/{userId}/media/{mediaId}/thumb.webp        ← CDN, immutable
users/{userId}/media/{mediaId}/feed.webp         ← CDN, immutable
users/{userId}/media/{mediaId}/avatar_s.webp
users/{userId}/media/{mediaId}/avatar_m.webp
users/{userId}/media/{mediaId}/video_720.mp4     ← video (BR-CT-08): the one rendition played
users/{userId}/media/{mediaId}/poster.webp       ← video: the still before playback (thumb.webp too)
# R2 (Reels): hls/{rendition}/…
```

Keys are built only inside `fn_create_upload_intent` and the worker; deletions flow through `pending_object_deletions`.

## 11. Data retention

| Data | Retention |
|---|---|
| Account pending deletion | 30 days → `fn_maint_purge_deleted_accounts` (counters fixed, objects queued, row deleted with cascade) |
| Soft-deleted posts / comments | 30 days |
| Hidden (moderated) content | Until report closed + 90 days |
| Refresh tokens / admin sessions | 7 days after expiry or revocation |
| Password reset codes | 24 h |
| Unattached upload intents | 24 h |
| Notifications | 90 days |
| Idempotency keys | 24 h |
| Reports, moderation actions, admin audit log | 2 years (confirm with legal) |
| Database backups | Daily, 14 days + 7-day PITR |

## 12. Redis (from Plan task 1.1 locally, 2.7 in the API)

| Key / queue | Purpose |
|---|---|
| `bull:media:*` | `process { mediaId }` — 3 attempts, exponential backoff |
| `bull:notifications:*` | `push { notificationId }` — 5 attempts; `jobId = notificationId` |
| `bull:maintenance:*` | Repeatable jobs calling `fn_maint_*` (§7.7) |
| `rl:{route}:{subject}` | Rate-limit counters |
| `user:status:{userId}` | Cached status for auth guard (60 s) |

All Redis state is reconstructable from PostgreSQL.

## 13. Migration plan (Plan Phase 1 — Database design)

Prisma prefixes migration folders with timestamps; names below are descriptive. A procedure is first created in the migration where every table it uses exists. A later migration that adds a capability replaces it: for example, `fn_follow_user`, `fn_like_post` and `fn_add_comment` get their notification inserts in `notifications`, and `fn_update_profile` gets avatars in `media_posts`. The left column is the Plan task number; all migrations are written, in this order, during Plan Phase 1. Each migration that adds tables also adds that module's **stored procedures and grants**.

```text
1.2   init                    extensions, enums, fn__touch_updated_at, roles, helper functions
1.4   users_auth              users, invite_codes, refresh_tokens, password_reset_codes,
                              device_push_tokens + auth/profile procedures
1.5   social_graph_search     follows, blocks, trigram indexes + social/search procedures
1.6   media_posts             media_assets, media_variants, posts, post_media, idempotency_keys,
                              pending_object_deletions + media/post procedures
1.8   engagement              likes, comments + engagement procedures
1.7   feed                    fn_get_home_feed, fn_get_post, fn_get_profile_posts
                              (after engagement: the feed reads likes for liked_by_me; same epic E4)
1.9   notifications           notifications + notification procedures
1.10  moderation_admin        reports, moderation_actions, admin_users, admin_sessions,
                              admin_audit_log + admin procedures
1.11  metrics_maintenance     daily_metrics + fn_maint_* procedures, final grants
—     phase1_review_fixes     Phase 1 code-review fixes (§16.1)
2.14  api_review_fixes        fn_change_password; changed profile-grid and admin procedures (§17)
```

## 14. Seed data (development & UAT only)

1 super-admin + 1 moderator (TOTP pre-enrolled with a known dev secret), 12 users (all 18+), random follow graph, 60 posts with sample images in MinIO, likes/comments/notifications, 2 open reports, 5 invite codes. Seed inserts **through the stored procedures** (also exercising them). Refuses to run when `NODE_ENV=production`.

## 15. Forward-compatibility

| Future feature | Already supported | Change later |
|---|---|---|
| ~~Carousel (R1.1)~~ | **Done in R1** (§18): 1–10 photos | — |
| ~~Video upload~~ | **Done in R1** (§18): `VIDEO`, `POSTER`, `VIDEO_720` | — |
| **Reels surface (R2)** | Video posts, `duration_ms`, variant model, `posts.type` | `REEL` type, `HLS_*` variants, `view_count`, `fn_get_reels_feed` |
| ~~Hashtags (R3)~~ | **Done in R1** (§18): `hashtags`, `post_hashtags` | Trending / ranking stays R3 |
| @mentions (R3) | Raw caption stored; the hashtag parser is the model | New table + MENTION notification |
| AI/ML (future, separate doc) | Interaction tables with timestamps | Defined in its own design document |
| Private accounts / DMs (R4) | — | New tables and modules |

## 16. Changes in version 1.2 (Phase 1 implementation)

| Area | Change | Why |
|---|---|---|
| Username format | The CHECK allows upper-case letters (`[A-Za-z0-9._]`); uniqueness stays case-insensitive. | v1.1's lower-case-only CHECK would have rejected `Amina`, making `citext` pointless (BR-AC-03). |
| Avatar flow | `fn_update_profile` accepts a not-yet-processed AVATAR upload and marks it UPLOADED; keys appear once the worker finishes. | No endpoint marks an avatar upload complete (TRD §5.1), so "must be READY" could never be met. |
| Refresh rotation | A revoked token that was never rotated (logout, suspension) returns `INVALID`, not `REUSE_DETECTED`. | Only a rotated token presented again indicates theft. |
| Comments order | `fn_get_post_comments` pages newest first; the app shows each page oldest → newest. | Same keyset rule as every list; App Flow §7.2 loads older comments on scroll up. |
| Profile of a blocked user | The blocker still gets the profile header with `is_blocked_by_me = true` (to unblock); grid and lists are empty. A user who blocked the viewer is `JA404`. | With "404 if blocked either way", `is_blocked_by_me` could never be true. |
| New procedures | `fn_ping`, `fn_admin_bootstrap_super_admin`, `fn_admin_change_password`; the helpers in §7.1. | Test harness (E0-05); creating the first admin; admins changing their password. |
| Feed query | Per-author top-N (`LATERAL … LIMIT`) through `posts_published_author_created_idx`, then the newest page. | Cost bounded by follows × page size, not by post history (task 1.13). |
| Search | Prefix stages through btree `text_pattern_ops` indexes; substring and similarity stage through the trigram indexes, for queries of 3+ characters. | Keeps search within the 50 ms budget at 10k users (task 1.13). |
| Error codes | `INVALID_VARIANT_KEY`, `CANNOT_REPORT_SELF`, `INVITE_NOT_FOUND`, `ADMIN_NOT_FOUND`; `EMAIL_TAKEN` also for admins. | New checks. |
| Daily metrics | Days are East Africa Time (`Africa/Dar_es_Salaam`). DAU = refresh-token rotations, new sessions and content written that day. | `last_active_at` alone cannot give retention for past days. |

### 16.1 Fixes from the Phase 1 code review (migration `phase1_review_fixes`)

| Procedure | Fix |
|---|---|
| `fn_reset_password` | The code comparison is NULL-safe: a missing code can never reset a password. |
| `fn_admin_record_login` | A correct password for a locked or disabled admin returns `locked = true` and is audit-logged as `LOGIN_BLOCKED`. Before, it raised an error, which also rolled back the audit row. |
| `fn__assert_admin` | Also rejects locked admins, so a lock applies at once, even while an access token is valid. |
| `fn_create_session` | A pending deletion can no longer be cancelled after the 30-day grace period. |
| `fn_maint_requeue_stuck_media` | Gives up 24 h after the media was attached (new column `media_assets.uploaded_at`), not 24 h after the upload intent was created. |
| `fn_maint_purge_deleted_accounts` | Locks posts before users, the order every procedure uses (no deadlocks). |
| `fn_admin_update_admin` | Locks every super-admin row and checks at least one active super-admin remains, so two super-admins cannot demote each other at once. |
| `fn_maint_purge_deleted_content` | Never removes content with an open report: deleting reported content cannot destroy the evidence. |
| `fn_maint_reconcile_counters` | `NULL` now means the last 25 hours; a full recount (which locks every row) must be asked for with `'-infinity'`. |
| `fn_create_post`, `fn_add_comment` | Shared, NULL-safe Idempotency-Key handling (`fn__claim_idempotency_key`). |

Not changed: two refreshes of the same token at the same moment still revoke the family (`REUSE_DETECTED`). This is required by story E1-04, and the app refreshes one at a time (Plan task 3.4).

## 17. Changes in version 1.3 (Phase 2 API review, migration `api_review_fixes`)

The Plan 2.14 review of the API against every App Flow screen ([07-api-review.md](07-api-review.md)) found these gaps in the procedures. The procedure tests are in `test/db/api-review.db-spec.ts`.

| Procedure | Change | Why |
|---|---|---|
| `fn_change_password` (new) | Sets the new hash and `password_changed_at`, revokes the refresh tokens of every other session family, and removes the push tokens of every other installation. | Settings → Change password (App Flow §11) had no procedure; the device that made the change stays signed in. |
| `fn_get_profile_posts` | On their own profile the viewer also gets `HIDDEN` posts. | App Flow §10.3: hidden content shows on the author's grid as "Removed for violating Community Guidelines". |
| `fn_admin_get_login_candidate` | Returns `display_name`. | Admin top bar (App Flow §15.1). |
| `fn_admin_get_user` | Returns `active_sessions` (live refresh-token families). | User detail (App Flow §15.5). |
| `fn_admin_list_invites` | Returns `used_by` (accounts registered with the code). | Invite codes page (App Flow §15.6). |
| `fn_admin_list_audit` | New trailing parameters `p_target_id`, `p_from`, `p_to` (defaults `NULL`, so existing calls still work). A target matches any id an entry touches; a user's entries include actions on their content. | Audit log filters (App Flow §15.7). |

The four admin procedures change their result columns or parameters, so the migration drops them before re-creating them (`CREATE OR REPLACE` cannot change a signature).

## 18. Changes in version 1.4 (R1 scope change of 2026-10-16, BRS §6.1)

Six migrations; the procedure tests are in `test/db/r1-scope.db-spec.ts` (22 tests).

| Migration | What it does |
|---|---|
| `r1_scope_enums` | `media_kind` VIDEO, `media_variant_type` POSTER and VIDEO_720, `post_type` VIDEO, `notification_type` REPLY. **On its own on purpose:** Postgres will not use a value added by `ALTER TYPE … ADD VALUE` in the transaction that added it, and the next migration's CHECKs do. |
| `r1_video_replies_hashtags` | `comments.parent_id` / `reply_count`; `hashtags`, `post_hashtags`. CHECKs: per-kind MIME and size (`media_assets_mime`, `media_assets_byte_size`), `media_assets_duration` (video only, ≤ 65 s), `media_assets_video_is_post`, `comments_replies_are_flat`, `comments_parent_not_self`, `comments_reply_count_nonneg`, `hashtags_tag_format`. Partial indexes for a visible thread and visible top-level comments. CHECKs compare `kind::text` so the planner never resolves the new enum label. |
| `r1_scope_procedures` | The procedures in §7 marked above. Seven changed their result type or arity, so they are dropped first. |
| `r1_reply_notification_target` | `notifications_target` admits REPLY (post + comment, like COMMENT); hashtags stored lower-case; replies keyset on the id. |
| `r1_media_duration_grant` | `jamii_app` may read `media_assets.duration_ms` (`GET /media/:id`). |
| `r1_feed_shows_own_processing` | `fn_get_home_feed` returns `status`, and the viewer's own PROCESSING posts (BR-FD-12). |
| `r1_admin_sees_video` | `fn_admin_get_post` carries the video rendition, poster and length, so a moderator can watch a reported video. |

**Counter rule for replies.** `posts.comment_count` counts replies, and a reply counts only while **both** it and its parent are visible. Deleting a top-level comment soft-deletes its thread; an admin hiding one leaves the replies' own `hidden_at` alone and adjusts the count by `1 + visible replies` each way, so unhiding restores exactly what is still visible in its own right. `fn_maint_reconcile_counters` recomputes this rule and `reply_count`; the tests assert zero drift after every delete and hide.

**Known limits, kept on purpose.** `reply_count` is a stored counter that does not know the viewer's blocks, so a thread can open shorter than its count (the app then shows the loaded number). Tag rows are never deleted. A run of more than 64 tag characters keeps its first 64.

## 19. Changes in version 1.5 (increment A of 2026-10-27, BRS §6.2)

Private accounts (BR-PR-06…09). Two migrations; the procedure tests are in
`test/db/private-accounts.db-spec.ts` (13 tests).

| Migration | What it does |
|---|---|
| `a_private_enums` | `notification_type` FOLLOW_REQUEST and FOLLOW_ACCEPTED, on their own for the same reason as `r1_scope_enums`. |
| `a_private_accounts` | `users.is_private` (default false, readable by `jamii_app` for `GET /me`); `follow_requests` (PK requester + target, `follow_requests_not_self`, index by target and time; no grant: procedures only). `notifications_target` admits the two new types (no post, no comment), each de-duplicated per pair like FOLLOW. The procedures in §7.3 marked above; nine changed their result type and are dropped first. |

**One rule, in one place.** `fn__can_see_content(viewer, author)` — own, public, or followed —
is the private-account rule. `fn__assert_post_visible` applies it, so post detail, likes,
comments, replies, reports, caption edit and delete all follow it with no change of their own;
a private post is the same `POST_NOT_FOUND` as a deleted one. `fn_get_profile_posts`,
`fn_get_followers` and `fn_get_following` return nothing to a viewer who may not see, and
`fn_get_hashtag_posts` leaves those posts out of the page and the count. The home feed needed no
change: it only ever showed people the viewer follows.

**Why a table and not a status on `follows`.** Every existing read of `follows` (feed, counters,
lists, reconcile) stays correct with no `WHERE status = …` added to it.

**Notifications.** A request writes FOLLOW_REQUEST for the owner; cancelling, declining and
accepting delete it. Accepting also writes the owner's FOLLOW ("started following you") as
already read — their own action, so never pushed — and FOLLOW_ACCEPTED for the requester, once
per pair. Going public accepts every pending request in one statement, without notifications.

**Known limits, kept on purpose.** Media objects are served by unguessable key with no signature,
so a URL someone already has keeps working after the account goes private. A request cancelled
and made again notifies again; the follow route's rate limit (200 a day) bounds it.

## 20. Planned for Kidili (BRS §6.3, 2026-10-31) — all built

A **draft** of the tables Kidili needs, so each stage of Plan §4 "Increment K" starts from an
agreed shape. Each stage writes the real migration, procedures and tests, then replaces its rows
below with a "Changes in version 1.x" section like §17–§19. Conventions stay as §1 and §6: UUIDv7
keys, `timestamptz`, `citext` where case-insensitive, writes only through `fn_*` procedures,
`jamii_app` granted procedures only. The direction behind it is TRD §19.

**K6 Shops — cart, orders, payments and delivery (2026-11-20).** The draft rows that stood here
(cart to ledger) are gone: the agreed shape is [11 Cart, payment and delivery design](11-payment-design.md)
§11 — no `payouts` or `ledger_entries` (D-23), and new bill, attempt, callback, agent and
delivery tables — and what was built is §30. Every Kidili table of §20 is now built and has its
"Changes in version" section (§21–§30).

**Visibility.** Stories reuse `fn__can_see_content`; room posts are public to anyone who can see
the room; messages are visible only to the conversation's two members; a seller's products are
hidden when `sellers.suspended_at` is set or the seller's account is suspended. Blocking applies to
every new table (stories, rooms, chat, shops).

## 21. Changes in version 1.8 (Kidili K1.5 of 2026-11-01, BRS §6.3)

Saved posts (BR-FD-13), built from the §20 draft row, which is removed. One migration,
`k_saved_posts`; the procedure tests are in `test/db/engagement.db-spec.ts` ("saved posts") and
the API's in `test/saved.e2e-spec.ts`.

| Migration | What it does |
|---|---|
| `k_saved_posts` | `saved_posts` (PK user + post, `saved_at`; cascades with the user and the post; index (user, saved_at DESC, post_id DESC) for the grid, and by post for the cascade; no grant: procedures only). New `fn_save_post`, `fn_unsave_post`, `fn_get_saved_posts`. `fn_get_home_feed` and `fn_get_post` gain `saved_by_me` and are dropped first. |

**Private by design.** Nobody but the saver can tell: no counter on `posts`, no notification,
and only `GET /me/saved` exists — there is no route to anyone else's list.

**Visibility.** Saving goes through `fn__assert_post_visible`, like a like. The Saved grid
applies the hashtag grid's rule at read time (PUBLISHED, author ACTIVE, no block either way,
`fn__can_see_content`) instead of deleting rows, so a post that comes back — unhidden, author
reinstated, followed again — is in the list again. Unsave does not check visibility: it only
removes the caller's own row and always answers `saved = false`, so it says nothing about the post.

**Paging** is on `(saved_at, post_id)`, most recently saved first, with the usual `fn__cursor`.

## 22. Changes in version 1.9 (Kidili K2.1 of 2026-11-01, BRS §6.3)

The Ocean (BR-OC-01) and video views (BR-OC-04), built from the §20 draft row, which is removed.
ADR-016: the Ocean is a read over the video posts R1 already makes, not a new content type. One
migration, `k_ocean`; the procedure tests are in `test/db/ocean.db-spec.ts`.

| Migration | What it does |
|---|---|
| `k_ocean` | `posts.view_count` (int, default 0). `post_views` (PK post + viewer, `viewed_at`; cascades with the post and the viewer; indexes by viewer for the account purge and by `viewed_at` for the counter check; no grant: procedures only). Partial index `posts_published_video_created_idx` on `posts (created_at DESC, id DESC) WHERE status = 'PUBLISHED' AND type = 'VIDEO'`. New `fn_get_ocean_feed`, `fn_record_post_view`. `fn_maint_reconcile_counters` and `fn_maint_purge_deleted_accounts` learn `view_count`. |

**The feed.** `fn_get_ocean_feed(viewer, cursor_time, cursor_id, limit)`: every PUBLISHED video
post the viewer may see, newest first, keyset on `(created_at, id)`, no ranking (D-4, Q-K1). The
rule is the hashtag grid's — author ACTIVE, nothing across a block either way, private accounts
only once followed (`fn__can_see_content`) — so it holds the viewer's own videos as well as
strangers' public ones. The row is the home feed's item (one `VIDEO` entry in `media`, with
`videoKey`, `posterKey`, `durationMs`) plus `view_count` and `following_author` for the rail's
Follow button. It walks the partial index and skips rows the viewer may not see; that is fine at
pilot scale, and the place to change if private accounts ever dominate the videos.

**Views.** `fn_record_post_view(viewer, post)` returns `(view_count, counted)`. Visibility as a
like (`fn__assert_post_visible`, else JA404). The first call per person inserts a `post_views`
row with `ON CONFLICT DO NOTHING` and adds 1 to `posts.view_count` in the same transaction
(TRD §19.3); repeats return `counted = false`. **Not counted:** the author watching their own
video, and photo posts (a no-op rather than an error, so a client calling it on any post does no
harm). No notification. An erased account's views come off other people's videos, like its likes.

## 23. Changes in version 1.10 (Kidili K2.5 of 2026-11-03, BRS §6.3)

The portal's post detail shows a video's views (BR-OC-04). One migration; the test is in
`test/db/ocean.db-spec.ts`.

| Migration | What it does |
|---|---|
| `k_admin_post_views` | `fn_admin_get_post` gains `view_count` after `comment_count` (0 for a photo post). A new column in `RETURNS TABLE` is not something `CREATE OR REPLACE` can do, so the migration drops the old version first; the grants block puts `EXECUTE` back. |

## 24. Changes in version 1.11 (Kidili K3.2 of 2026-11-03, BRS §6.3)

Stories (BR-ST-01…08), built from the §20 draft rows, which are removed. Two migrations; the
procedure tests are in `test/db/stories.db-spec.ts` (16).

| Migration | What it does |
|---|---|
| `k_stories_enums` | `media_purpose` + `STORY`, `report_target_type` + `STORY`, `moderation_action_type` + `REMOVE_STORY`. On their own, as `r1_scope_enums`: a value added by `ALTER TYPE … ADD VALUE` cannot be used in the same transaction. |
| `k_stories` | `stories` (`id`, `author_id`, `media_id` unique, `text` ≤ 200, `status` as `post_status`, `view_count`, `like_count`, `published_at`, `expires_at`, `hidden_at`, `deleted_at`, `created_at`; cascades with the author and the media) and `story_views` (PK story + viewer, `viewed_at`, `liked_at`). Partial indexes: live stories per author, and ended ones for the expiry job. `reports.target_story_id` and `moderation_actions.target_story_id` (SET NULL); `reports_target` and the open-report dedupe index learn stories. `media_assets_video_is_post` now allows a video for a story. No grants on the new tables: procedures only. New: `fn__assert_story_visible`, `fn_create_story`, `fn_get_story_tray`, `fn_get_user_stories`, `fn_view_story`, `fn_set_story_like`, `fn_get_story_viewers`, `fn_delete_story`, `fn_maint_expire_stories`, `fn_admin_remove_story`. Changed: `fn_complete_media_processing` and `fn_fail_media_processing` (a story follows its media), `fn_submit_report` (STORY), `fn_admin_list_reports` (gains `target_story_id`, so it is dropped first), `fn_admin_get_report` (a story preview), `fn_maint_purge_deleted_accounts` (a purged viewer comes off other people's stories). |

**Life of a story.** An upload intent with purpose `STORY` (one photo, or one video ≤ 60 s) →
`fn_create_story` makes it `PROCESSING`; the media worker's `fn_complete_media_processing`
publishes it and sets `expires_at = published_at + 24 h`, so a slow transcode never eats into
the day. `FAILED` follows the media. The author can delete it (`DELETED` at once, views gone,
media queued); an admin can remove it (`HIDDEN`, `REMOVE_STORY` in `moderation_actions`).

**Visibility (BR-ST-03)** is the posts rule — author `ACTIVE`, no block either way, private
accounts only for approved followers (`fn__can_see_content`) — plus `status = 'PUBLISHED' AND
expires_at > now()` in every read, so a story ends exactly on time whatever the job does. Anything
else is `JA404 STORY_NOT_FOUND`; reading a person's stories you may not see returns an empty list
instead, so the answer says nothing about why.

**The tray (BR-ST-04)** is the viewer (also while their newest story is still processing, for
the spinner ring) and then people they follow with a live story, unseen first, newest first,
at most 100. The app puts rings on avatars from the same list, so feed and profile procedures are
unchanged.

**Views and likes** are one `story_views` row per person (`ON CONFLICT DO NOTHING`, counters in
the same transaction, TRD §19.3); a like is `liked_at` on that row, so it counts as a view. The
author's own views and likes are not counted. Only the author reads the counts and the viewers
list (`fn_get_story_viewers`, latest first, nobody across a block). No notification.

**Expiry (BR-ST-02).** `fn_maint_expire_stories`, every 15 minutes: stories that ended over an
hour ago (the grace period lets a story opened just before the end finish), and failed ones a day
on, become `DELETED`, lose their views and have their media queued for deletion. **A story with
an open report is skipped** until the report is closed, so the moderator can still see it; nobody
else can, since it has ended. Rows stay (small, and reports point at them); the account purge
removes them with their author.

## 25. Changes in version 1.12 (Kidili K5.2 of 2026-11-04, BRS §6.3)

One-to-one chat (BR-CH-01…10, D-19), built from the §20 draft rows, which are removed. Two
migrations; the procedure tests are in `test/db/chat.db-spec.ts` (12).

| Migration | What it does |
|---|---|
| `k_chat_enums` | `media_purpose` + `MESSAGE`, `report_target_type` + `MESSAGE`, `moderation_action_type` + `REMOVE_MESSAGE`, on their own as before. |
| `k_chat` | New enums `chat_member_state` (ACTIVE, REQUESTED, DECLINED) and `message_kind` (TEXT, PHOTO, POST, STORY_REPLY). `conversations` (one per pair, `user_a < user_b`, `started_by`, `last_message_id/at`), `conversation_members` (PK conversation + user; `state`, `unread_count`, `read_up_to`, `delivered_up_to`, `muted`, `cleared_at`, `last_message_at`; index for the Chats list), `messages` (`client_id` unique per sender, `kind`, `body` ≤ 2000, `media_id`, `ref_post_id`, `ref_story_id`, `deleted_at`; a CHECK on what each kind carries). `reports.target_message_id`, `moderation_actions.target_message_id`; `reports_target` and the dedupe index learn messages. No grants: procedures only. New: `fn_send_message`, `fn_get_conversations`, `fn_get_conversation_with`, `fn_get_messages`, `fn_mark_conversation_read`, `fn_mark_messages_delivered`, `fn_answer_message_request`, `fn_delete_message`, `fn_update_conversation`, `fn_get_chat_counts`, `fn_get_message_push`, `fn_admin_remove_message`. Changed: `fn_submit_report` (MESSAGE), `fn_admin_list_reports` (gains `target_message_id`, dropped first), `fn_admin_get_report` (a message with its ten previous ones), `fn_maint_purge_deleted_accounts` (the other person's photos in a purged person's chats). |

**Requests (BR-CH-04, Q-K8).** The first message to someone who does not follow the sender makes
the recipient's side `REQUESTED`: it is in their Requests, not their Chats. Until they accept,
the sender may not send a second message (`JA403 MESSAGE_REQUEST_PENDING`) and sees no read or
delivered marks. Accept → `ACTIVE`; replying from Requests accepts too. Delete → `DECLINED` and
cleared for them; the sender is not told and still cannot write again.

**Sending (BR-CH-10).** `fn_send_message` is the source of truth; the API publishes the live event
and queues the push after commit. A resend with the same `(sender, client_id)` returns the first
message (`replayed`). A block either way is `JA403 BLOCKED`, and a blocked pair's chat leaves
both lists. Kinds: TEXT, PHOTO (an upload with purpose `MESSAGE`, processed like a photo but with
**private** variants — see TRD §19.2), POST (a post the sender can see, BR-CH-06), STORY_REPLY (a
live story of the recipient's, BR-ST-07).

**Marks (BR-CH-03).** Message ids are UUIDv7, so "read up to" and "delivered up to" are one id
each per person, only ever moving forward; the unread count is kept with them. Delivered moves
when the recipient's app connects or receives a message (`fn_mark_messages_delivered`).

**For yourself.** Mute (no pushes), and "Delete chat" (`cleared_at`: earlier messages are gone for
you, and the chat returns to your list only with a new message). **For both.** A sender deletes a
message (`deleted_at`, body cleared, photo queued); so can an admin from a report.

**Privacy (BR-CH-08/09).** Only the two members read a chat. A reported message shows the admin
that message and the **ten before it**, never the whole conversation.

**Pushes.** `fn_get_message_push` returns the recipient's devices unless the message is deleted or
already read, older than an hour, the chat muted or declined, or there is a block. A request says
so instead of showing its text.

**Purge.** A purged person's conversations go with them (cascade), with the other person's photos
in them queued for deletion.

## 26. Changes in version 1.13 (Kidili K4.2 of 2026-11-04, BRS §6.3)

Udaku rooms (BR-UD-01…11, D-18), built from the §20 draft rows, which are removed. Two
migrations; the procedure tests are in `test/db/rooms.db-spec.ts` (16).

| Migration | What it does |
|---|---|
| `k_rooms_enums` | `media_purpose` + `ROOM_POST`; `report_target_type` + `ROOM`, `ROOM_POST`; `moderation_action_type` + `HIDE_ROOM_POST`, `UNHIDE_ROOM_POST`, `CLOSE_ROOM`, `REOPEN_ROOM`, `VERIFY_ROOM`, `UNVERIFY_ROOM`, `VERIFY_USER`, `UNVERIFY_USER` — on their own, as before. |
| `k_rooms` | New enums `room_topic` (NEWS, ENTERTAINMENT, MUSIC, SPORTS, BUSINESS, FASHION, FOOD, TECH, FAITH, EDUCATION, COMMUNITY, OTHER), `room_post_kind` (TEXT, PHOTO, VIDEO, POLL), `room_reaction` (LOVE, FIRE, LAUGH, WOW, SAD, CLAP). `users.is_verified`. `rooms` (`host_id`, `name` citext 2–60, unique per host among rooms not deleted, `about` ≤ 300, `topic`, `avatar_media_id`, `is_listed`, `is_verified`, `member_count`, `post_count`, `last_post_id/at`, `closed_at` and `closed_reason` together, `deleted_at`), `room_members` (PK room + user; `joined_at`, `left_at`, `banned_at`, `muted`, `read_up_to`, `last_pushed_at`), `room_posts` (`kind`, `body` ≤ 2000, `status` as `post_status`, `reaction_count`, `reaction_counts` jsonb, `vote_count`, `view_count`, `hidden_reason`), `room_post_media` (like `post_media`), `room_reactions` (PK post + user), `room_poll_options` (positions 0–3), `room_poll_votes` (PK post + user). Partial indexes for Rooms to join (listed, open, by members) and a room's published posts; a trigram index on names. `reports.target_room_id` / `target_room_post_id` and the same on `moderation_actions` (SET NULL); `reports_target` and the open-report dedupe index learn them. `media_assets_video_is_post` allows a room post's video. No grants on the new tables: procedures only. New: `fn__assert_room_visible`, `fn__assert_room_host`, `fn__assert_room_member`, `fn__publish_room_post`, `fn__attach_room_avatar`, `fn__bump_reaction`, `fn__room_poll`, `fn__room_post_media`, `fn__room_unread`, `fn_create_room`, `fn_update_room`, `fn_delete_room`, `fn_get_room`, `fn_get_my_rooms`, `fn_get_rooms_to_join`, `fn_get_udaku_counts`, `fn_join_room`, `fn_leave_room`, `fn_set_room_muted`, `fn_mark_room_read`, `fn_create_room_post`, `fn_get_room_posts`, `fn_delete_room_post`, `fn_set_room_reaction`, `fn_vote_room_poll`, `fn_get_room_members`, `fn_set_room_member`, `fn_get_room_post_push`, `fn_admin_list_rooms`, `fn_admin_get_room`, `fn_admin_set_room_post_hidden`, `fn_admin_set_room_closed`, `fn_admin_set_room_verified`, `fn_admin_set_user_verified`. Changed: `fn_complete_media_processing` (publishes a room post; gains `room_post_id` and `room_post_published`, so it is dropped first), `fn_fail_media_processing`, `fn_submit_report` (ROOM, ROOM_POST), `fn_admin_list_reports` (gains the room targets; dropped first), `fn_admin_get_report` (a room or room post preview), `fn_get_profile` and `fn_admin_get_user` (`is_verified`; dropped first), `fn_maint_purge_deleted_accounts` (rooms, reactions, votes). |

**Who sees a room (BR-UD-03, BR-UD-10).** Anyone may open a room that is not deleted, whose host
is `ACTIVE`, with no block either way with the host, and that has not banned them; listed or
not (an unlisted room opens by link and never shows in Rooms to join). Anything else is
`JA404 ROOM_NOT_FOUND`. Rooms are public broadcasts: a private account's rooms are not limited to
its followers. A **closed** room still opens, with `closed = true` and no posts; only its host
gets the reason.

**Members.** The host is the first member. Join is idempotent; a first join starts the read mark
at the latest post, so unread starts at 0. Leaving (or being removed by the host) sets
`left_at` and keeps the row and its read mark; a **ban** also sets `banned_at`, and the room is
then gone for that person until the host lifts it. The host cannot leave (`HOST_CANNOT_LEAVE`);
they delete the room instead (`deleted_at`, every post `DELETED`, all media queued).
`member_count` counts members not left or banned, the host included. At most 20 rooms per host.

**Posts (BR-UD-02, BR-UD-05).** Only the host, only in an open room: TEXT; PHOTO (1–10 uploads with
purpose `ROOM_POST`, sized as posts); VIDEO (one, ≤ 60 s); POLL (question ≤ 300, 2–4 distinct
options ≤ 80). Text and polls publish at once; photos and videos when all their media is READY
(`fn__publish_room_post`, called by `fn_complete_media_processing`, which now says
`room_post_published` so the worker can queue the push). The host also sees their own
processing, failed and hidden posts, with an admin's reason. Poll results are returned once the
viewer has voted, and always to the host; a vote is final (`ALREADY_VOTED`).

**Reactions (BR-UD-04, Q-K7)** are one row per member per post, changeable and removable; the post
keeps `reaction_count` and `reaction_counts` (`{"LOVE": 3, …}`, zeros removed) in the same
transaction, with the post row locked first. Only members react and vote (`NOT_A_MEMBER`).

**Unread and views (BR-UD-06, BR-UD-08).** Post ids are UUIDv7, so a member's `read_up_to` orders
every post. Unread is the published posts after it, counted up to 100. `fn_mark_room_read` only
moves it forward, never past the latest post, and adds one view to every post it passes — so a
post's `view_count` is the members who have read up to it, each once (the host's own posts are
already behind their mark). The Udaku tab's dot is `fn_get_udaku_counts`: open, unmuted rooms
with something unread.

**Pushes (App Flow §16.6 step 7).** `fn_get_room_post_push` returns the devices of the members to
tell, and claims them by setting `last_pushed_at`: a member is pushed at most once per room per
10 minutes, never for a post they have read, a muted room, a block either way with the host, or
a post over an hour old. There is no Activity row: the Udaku tab and its unread counts are the
rooms' own list, as Chat's is.

**Moderation (BR-UD-09, BR-UD-11).** Reports take `ROOM` (the host is the reported user) and
`ROOM_POST`. An admin hides and unhides a post (`hidden_reason` is the note, which the host sees
in the room — that is how they are told why), closes and reopens a room (`closed_reason`, shown
to the host), and gives or removes the **verified** mark on a room or an account; nobody can ask
for it in the app. Every action is a `moderation_actions` row.

**Purge.** A purged host's rooms go with them (cascade). A purged member leaves other people's
rooms, and their reactions and votes come off those posts' counts.

## 27. Changes in version 1.14 (Kidili K6a of 2026-11-04, BRS §6.3)

Sellers (BR-SH-02/03, D-17, NFR-11), built from the §20 draft rows `seller_applications` and
`sellers`, which are removed. Two migrations; the procedure tests are in
`test/db/sellers.db-spec.ts` (7).

| Migration | What it does |
|---|---|
| `k_sellers_enums` | `media_purpose` + `SELLER_ID`; `notification_type` + `SELLER_APPROVED`, `SELLER_REJECTED`; `moderation_action_type` + `APPROVE_SELLER`, `REJECT_SELLER`, `SUSPEND_SELLER`, `REINSTATE_SELLER`. |
| `k_sellers` | New enums `payout_network` (MPESA, MIXX, AIRTEL_MONEY), `shop_category` (FASHION, BEAUTY, PHONES, ELECTRONICS, HOME, FOOD, CRAFTS, BOOKS, KIDS, SPORTS, HEALTH, OTHER), `seller_application_status` (PENDING, APPROVED, REJECTED). `seller_applications` (`shop_name` 2–60, `category`, `about` ≤ 300, `region` 2–40, `payout_network`, `payout_msisdn` `+255[67]XXXXXXXX`, `legal_name`, `nida_enc` bytea, `nida_last4`, `id_media_id`, `rules_accepted_at`, `status`, `reason`, `reviewed_by_id`, `reviewed_at`; one PENDING per person; a rejection has a reason and keeps neither `nida_enc` nor `id_media_id`) and `sellers` (PK `user_id`; `application_id`, shop, category, region, payout network and number, `delivery_fee_tzs` bigint 0–1,000,000, `offers_pickup`, `approved_at`, `suspended_at` with `suspended_reason`). An ID photo is never a video. `notifications_no_self` and `notifications_target` allow the two seller decisions, whose actor is the applicant. No grants on the new tables. New: `fn_submit_seller_application`, `fn_get_my_seller`, `fn_update_seller_settings`, `fn_admin_list_seller_applications`, `fn_admin_get_seller_application`, `fn_admin_get_seller_id_photo`, `fn_admin_decide_seller_application`, `fn_admin_set_seller_suspended`. |

**Identity data (NFR-11, TRD §19.5).** The NIDA number is sealed by the API (AES-256-GCM) before it
reaches the database; only its last four digits are readable here, and the portal shows only
those. The ID photo is an upload with purpose `SELLER_ID`, processed like a chat photo into
variants without a file extension, so the bucket's public read never serves it; the admin API
presigns a short-lived link. `fn_admin_get_seller_id_photo` writes an `admin_audit_log` row
(`SELLER_ID_VIEWED`) on every look. A **rejection** deletes both at once (`nida_enc` cleared, the
photo queued for deletion); an approved seller's are kept while they sell, and go with the account
(cascade, and the purge's `users/{id}/` prefix).

**Decisions (BR-SH-03).** Only a PENDING application is decided. Approve creates the `sellers` row
from the application; reject records the note as the reason the applicant reads. Either way the
applicant gets a notification (Activity row and push, actor = themselves) and the action is in
`moderation_actions`. A rejected applicant may apply again; a seller may not. An admin suspends a
seller with a reason the seller sees (`suspended_at` hides their products from K6b on) and
reinstates them.

**My shop (Q-K5).** `fn_update_seller_settings` sets the one delivery fee per shop order and
whether pick-up is offered.

## 28. Changes in version 1.15 (Kidili K6b of 2026-11-18, BRS §6.3)

The catalogue (BR-SH-01, 04, 05, 15; D-17), built from the §20 draft rows `products` and
`product_options`, which are removed (with the PRODUCT report target). Two migrations; the
procedure tests are in `test/db/products.db-spec.ts` (9).

| Migration | What it does |
|---|---|
| `k_products_enums` | `media_purpose` + `PRODUCT`; `report_target_type` + `PRODUCT`; `moderation_action_type` + `HIDE_PRODUCT`, `UNHIDE_PRODUCT`. |
| `k_products` | New enum `product_status` (ACTIVE, PAUSED, DELETED). `products` (`seller_id` → `sellers`, `name` 2–80, `category` `shop_category`, `description` ≤ 2000, `price_tzs` bigint 100–100,000,000, `pickup_allowed`, `status`, `hidden_at` with `hidden_reason`, `deleted_at` exactly when DELETED), `product_media` (`product_id`, `media_id` unique, `position` 0–9) and `product_options` (`label` ≤ 40 or null, `stock` 0–100,000, `reserved` ≤ stock for payments in progress, `position` 0–19, `removed_at`; labels unique per product ignoring case among the options not removed). Shops indexes: on sale newest first, by category, and a trigram index on the name. `reports.target_product_id` and `moderation_actions.target_product_id`; `reports_target` and `reports_open_dedupe` take the new target. A product photo is never a video (`media_assets_video_is_post`). No grants on the new tables. New: `fn__assert_selling`, `fn__product_media`, `fn__product_cover`, `fn__product_options`, `fn__product_on_sale`, `fn__save_product_parts`, `fn_create_product`, `fn_update_product`, `fn_set_product_paused`, `fn_delete_product`, `fn_get_shop_products`, `fn_get_my_products`, `fn_get_product`, `fn_get_shop`, `fn_admin_list_products`, `fn_admin_get_product`, `fn_admin_set_product_hidden`. Changed: `fn_submit_report`, `fn_admin_list_reports` (returns `target_product_id`, so it is dropped and re-created) and `fn_admin_get_report`. |

**On sale (`fn__product_on_sale`).** A buyer sees a product when it is ACTIVE, not hidden by an
admin, its seller is neither suspended by Kidili nor anything but an ACTIVE account, at least one of
its photos is READY, and there is no block either way. Shops (`fn_get_shop_products`) applies the
same rule inline, newest first by `(created_at, id)`. The seller always sees their own products
that are not deleted, with every photo and its state, and the reason when an admin hid one.

**Photos and options (`fn__save_product_parts`).** New product and Edit product send the whole
product. Photos are 1–10 of the seller's uploads with purpose PRODUCT, or photos the product already
has; a photo left out is queued for deletion; new ones go to the media worker, and
`fn_complete_media_processing` needs no change (a product photo publishes nothing). Options are
either one option with no label (a product without choices) or 1–20 named ones. An option sent with
its id keeps that row, so carts and orders (K6c) that name it follow it; an option left out gets
`removed_at` rather than being deleted. Every option is removed first and the ones sent come back,
so two options may swap labels in one edit.

**Selling while suspended (D-17).** A suspended shop cannot list or edit (JA403 SELLER_SUSPENDED)
but can pause or delete; its products are off sale until it is reinstated.

**Deleting.** A product is never deleted outright: it becomes DELETED, kept for orders that name
it, and its photos are deleted at once.

**Reports and hiding (BR-SH-15).** A product on sale can be reported; the reported user is the
seller. The portal hides a product with a note that the seller reads in My shop, and can put it
back; both go to `moderation_actions` with `target_product_id`, and a report given is closed.

## 29. Changes in version 1.16 (Kidili K6a.2 of 2026-11-18)

Apply to sell starts by signing in to the applicant's Lipa merchant account (BR-SH-02, TRD §19.5).
The API does the sign-in; the database keeps which Lipa account it was and makes sure one Lipa
account belongs to one shop. One migration; the procedure tests are in `test/db/sellers.db-spec.ts`
(8, one new).

| Migration | What it does |
|---|---|
| `k_lipa_merchant` | `seller_applications` + `lipa_code` varchar(20) (digits, 3–20), `lipa_name` varchar(100) (the display name on Lipa), `lipa_tin` varchar(20), `lipa_verified_at` timestamptz (set exactly when `lipa_code` is; both null for applications sent before K6a.2). `sellers` + `lipa_code` (unique). A rejected application keeps the Lipa code and name, not the TIN (`seller_applications_rejected_forgets_tin`). `seller_applications_one_pending_lipa`: a unique index on `lipa_code` over PENDING rows, so two people never wait on one Lipa account. |

| Procedure | Change |
|---|---|
| `fn_check_seller_merchant(viewer, lipa_code)` | New. `POST /sellers/merchant-check` runs it before signing in to Lipa, and `fn_submit_seller_application` runs it again: JA409 `ALREADY_SELLER`, JA409 `APPLICATION_PENDING`, JA400 `APPLICATION_INVALID` (not 3–20 digits), JA409 `MERCHANT_IN_USE` (the code is another user's shop or waiting application). The same person may apply again with it after a rejection. |
| `fn_submit_seller_application` | Gains `p_lipa_code` (required), `p_lipa_name`, `p_lipa_tin`; stores them with `lipa_verified_at = now()`. Locks the user row, then checks as above; a race on the pending-Lipa index becomes JA409 `MERCHANT_IN_USE`. The name and NIDA number it gets are the Lipa account's when Lipa had them (the API decides). |
| `fn_admin_decide_seller_application` | Approve copies `lipa_code` to `sellers`; reject also clears `lipa_tin`. |
| `fn_admin_get_seller_application` | Returns `lipa_code`, `lipa_name`, `lipa_tin`, `lipa_verified_at`. |

## 30. Changes in version 1.17 (Kidili K6c–K6f of 2026-11-20)

The cart, orders, payments straight to the seller's Lipa account through the Jamii billing gateway
(D-23, D-24) and delivery tracking, built from [11 Cart, payment and delivery design](11-payment-design.md)
§11 (BR-SH-07…19; tracker [P1](backlog/k6-payments-delivery.md)). No payouts or ledger. Three
migrations, and two more with the API (tracker P2, 2026-11-23); the procedure tests are in
`test/db/orders.db-spec.ts` (21).

| Migration | What it does |
|---|---|
| `k_orders_enums` | `notification_type` + ORDER_PAID, PAYMENT_RECEIVED, ORDER_READY, ORDER_SENT, ORDER_DELIVERED, ORDER_COMPLETED, ORDER_CANCELLED, ORDER_PROBLEM, REFUND_OWED, AGENT_INVITED, DELIVERY_ASSIGNED, DELIVERY_FAILED, HANDOVER_LOCKED. `moderation_action_type` + RESOLVE_PAYMENT, DECIDE_ORDER_PROBLEM, RECORD_REFUND, UNLOCK_HANDOVER. |
| `k_orders` | New enums `order_status`, `fulfilment`, `order_actor`, `order_flag` (REFUND_OWED, DOUBLE_PAID, HANDOVER_LOCKED), `order_event_kind`, `bill_status`, `payment_channel`, `payment_attempt_status`, `payment_result_source` (CALLBACK, STATUS_QUERY), `payment_outcome`, `payment_result_processing` (APPLIED, NO_CHANGE, HELD, UNMATCHED), `delivery_status`, `agent_status`. Tables below. `notifications.order_id` and `moderation_actions.target_order_id`. No grants on the new tables. 60 procedures, 8 of them helpers. |
| `k_orders_fixes` | `notifications_target` takes the order types (they carry `order_id` and nothing else; AGENT_INVITED carries nothing). `fn_add_delivery_locations` and `fn_delivery_failed` check the viewer before their input, as every viewer procedure does. |
| `k_orders_notifications` (P2.11) | `fn_get_notifications` returns `order_id`, `order_number` and `shop_name` (the order's shop, or for AGENT_INVITED the inviting shop), and order notifications are always available; `fn_get_push_payload` returns the same plus `order_total_tzs`, for the push text in English and Swahili. Both dropped and re-created (new result columns). |
| `k_payments_reconcile` (P2.9) | `fn_list_payment_work` gains `RECENT`: bills issued in the last 48 hours whose order was not paid, for the hourly reconciliation to ask the gateway about. |

| Table | Columns and rules |
|---|---|
| `cart_items` | PK (`user_id`, `product_option_id`); `quantity` 1–99; `added_price_tzs` (the price the buyer last saw). |
| `orders` | `id`; `number` bigserial from 1001 (#1001); `buyer_id`, `seller_id` (SET NULL when an account is erased: the record stays); `status`; `fulfilment`; `items_tzs` > 0, `delivery_tzs` ≥ 0, `total_tzs` = their sum; `address` jsonb (required for DELIVERY); `phone` (+255 and 9 digits); `note` ≤ 300; `flags` order_flag[]; `payment_due_at`; a time per step; `cancelled_by` with `cancelled_at`; `cancel_reason`; `problem_at` with `problem_details`; `refunded_at`; `handover_hash`, `handover_sealed`, `handover_tries`. Paid states need `paid_at`. Indexes: buyer, seller and all by newest; awaiting payment by deadline; delivered by time; flags (GIN). |
| `order_items` | Frozen at checkout: `name`, `option_label`, `cover` (jsonb), `price_tzs`, `quantity` 1–99, `position`; `product_id` / `product_option_id` SET NULL. |
| `order_events` | `id` bigserial — the `seq` of the real-time events and the catch-up cursor; `kind`, `status` (the state moved to or what happened: BILL_ISSUED, PAID_LATE, DOUBLE_PAID, HELD, WRONG_CODE, HANDOVER_LOCKED, REFUND_RECORDED…), `actor`, `actor_id`, `note`, `data`. Append-only. |
| `payment_bills` | One per order; `reference` unique (`KDL-<number>`); `gateway_ref` unique (the gateway's own); `qr_payload`; `amount_tzs`; `merchant_code` (the seller's Lipa code at checkout); `status`; `tries`, `last_error`; `expires_at` (deadline + 10 min); `request_log` (masked). |
| `payment_attempts` | `bill_id`, `order_id`, `buyer_id`; `channel`; `msisdn` (255 and 9 digits for a push, none for CARD and QR); `status`; `provider_ref`; `callback_reference` unique; `amount_tzs` as reported; `gateway_message`; `held_reason` (required when HELD); `request_log`; `sent_at`, `expires_at`, `settled_at`. **`payment_attempts_one_live`**: at most one CREATED / SENT / PENDING_CONFIRMATION push or card attempt per order. |
| `payment_results` | Every callback (G6) and status answer (G5) applied or refused: `source`, `callback_reference` unique, `bill_reference`, `bill_id`, `attempt_id`, `outcome`, `amount_tzs`, `merchant_code`, `transaction_ref`, `result_code`, `result_message`, `processing`, `reason` (NO_BILL, AMOUNT_MISMATCH, MERCHANT_MISSING…), `source_ip`, `payload` (masked). The design called it `payment_callbacks`. |
| `shop_agents` | PK (`seller_id`, `user_id`); `status` INVITED, ACTIVE, DECLINED, REMOVED; `invited_at`, `answered_at`. |
| `deliveries` | PK `order_id` (one per delivery order, made when it is paid); `agent_id` (an agent or the seller; SET NULL); `status`; a time per step; `fail_reason`. |
| `delivery_locations` | `id`; `order_id` → `deliveries`; `at`, `lat`, `lng` (in range), `accuracy_m` 0–10,000. |

**Locks (SP-06).** Every procedure that changes an order locks the bill, then the order
(`fn__lock_order`), then attempts, then product options by id. Two callbacks for the same bill on two
connections apply one after the other: the second finds the order paid and records DOUBLE_PAID
(tested).

**Stock.** `fn_place_order` adds the quantities to `product_options.reserved`; paying takes them
from `stock` and `reserved`; cancelling an unpaid order gives `reserved` back. A late payment for a
cancelled order takes `stock` again only if every line is still free. The cart counts the buyer's
own unpaid order as theirs, so it never flags their own hold.

**Settings are parameters.** The 30-minute payment window, push and card expiry, 60-second wait
between attempts, 5 pushes per order, 50 cart lines, 20 agents, 5 handover tries, 3 days to
complete and 7 days of locations are procedure parameters with those defaults; the API passes its
configured values.

**Handover code.** The API makes the 4 digits, passes their HMAC and a sealed copy when it applies a
payment; the database only compares HMACs and never sees the digits. A wrong code is an answer
(`WRONG_CODE`, `tries_left`), not an error, so the count survives.

| Procedure | Does |
|---|---|
| `fn__order_event`, `fn__notify_order`, `fn__lock_order`, `fn__person_json`, `fn__cart_lines`, `fn__cancel_unpaid`, `fn__settle_success`, `fn__assert_delivery_agent` | Helpers: the timeline, an order's Activity row, the lock order, a person as an order shows them, cart lines with flags, cancelling unpaid, settling a success (paid, paid late, refund owed, double paid), the assigned agent check |
| `fn_get_cart`, `fn_set_cart_item`, `fn_clear_cart_shop` | The cart (design §4) |
| `fn_place_order`, `fn_cancel_unpaid_order`, `fn_get_orders`, `fn_get_order`, `fn_get_order_events`, `fn_get_handover_code` | Checkout and the buyer's and seller's orders (design §5.2, §7.3, §13) |
| `fn_get_bill_to_issue`, `fn_record_bill_issued`, `fn_record_bill_failed`, `fn_retry_bill` | The bill and G1 (design §5.2) |
| `fn_start_payment_attempt`, `fn_record_attempt_sent`, `fn_record_attempt_failed`, `fn_expire_payment_attempt`, `fn_expire_unpaid_order`, `fn_apply_payment_result`, `fn_get_payment_attempt`, `fn_get_attempt_context`, `fn_list_payment_work` | Paying, the callback and G5 answers, timeouts, the jobs' sweep (design §5.3–§6.4, §7.4) |
| `fn_seller_mark_ready`, `fn_seller_mark_sent`, `fn_seller_cancel_paid_order`, `fn_confirm_received`, `fn_raise_order_problem`, `fn_maint_auto_complete_orders` | The order after payment (design §6.1, §10) |
| `fn_invite_shop_agent`, `fn_answer_agent_invite`, `fn_remove_shop_agent`, `fn_get_shop_agents`, `fn_get_my_agent_shops`, `fn_assign_delivery`, `fn_delivery_collected`, `fn_delivery_start`, `fn_add_delivery_locations`, `fn_get_delivery_location`, `fn_delivery_handover`, `fn_delivery_failed`, `fn_seller_unlock_handover`, `fn_get_my_deliveries`, `fn_maint_purge_delivery_locations` | Agents and delivery (design §9) |
| `fn_admin_list_orders`, `fn_admin_get_order`, `fn_admin_get_order_locations` (audited, only after a problem), `fn_admin_list_payments`, `fn_admin_list_payment_results`, `fn_admin_resolve_payment`, `fn_admin_decide_order_problem`, `fn_admin_record_refund`, `fn_admin_unlock_handover` | The portal (design §14; SP-19: a note each, `moderation_actions`, the timeline) |

**Not yet.** The portal dashboard tile for payments waiting for review comes with P4.3. An account
erased while it has open orders keeps the orders, with the person shown as gone.

## 31. A super-admin sets passwords (I.11, 2026-12-01)

For UAT, where reset emails do not reach testers (TRD AP-09). Two migrations; tests in
`test/db/admin.db-spec.ts` and `test/db/authz.db-spec.ts`.

| Migration | What it does |
|---|---|
| `i_set_password_enums` | `moderation_action_type` + `SET_USER_PASSWORD`, on its own as before. |
| `i_set_password` | `fn_admin_set_user_password`: sets the hash, revokes every refresh token, removes push tokens, spends unused reset codes; the status stays; `moderation_actions` row. `fn_admin_set_admin_password`: sets the hash, ends the admin's sessions, lifts the lock; `JA409 INVALID_STATE` for oneself; `admin_audit_log` row `PASSWORD_SET`. Both SUPER_ADMIN only, with a reason. |

## 32. Payment review (K6 P7, 2026-12-01)

From [13 Payment review](13-payment-review.md). One migration, functions only: `k_payments_review`.
Tests in `test/db/orders.db-spec.ts`.

| Procedure | Change |
|---|---|
| `fn_get_payments` (new) | `GET /payments`: the buyer's payments, or the money a seller's shop received (SUCCEEDED only, no phone number); state and order filters; keyset paging |
| `fn__payment_held`, `fn__card_tried` (new) | Helpers: a payment waits for an admin; a card page was opened for the order |
| `fn_start_payment_attempt`, `fn_cancel_unpaid_order`, `fn_place_order` | `PAYMENT_BEING_CHECKED` while a payment is HELD. A cancel also refuses while a prompt is on the phone (`PAYMENT_IN_PROGRESS`) |
| `fn_expire_unpaid_order` | Leaves an order with a HELD payment alone |
| `fn_expire_payment_attempt` | Also a CREATED attempt over 2 minutes old |
| `fn_list_payment_work` | ATTEMPTS: those CREATED ones, and for an hour CARD attempts superseded or expired with the bill unpaid (`due_at` null). ORDERS and RECENT: not while HELD; `channel` is CARD when a card page was opened |
| `fn_apply_payment_result` | A STATUS_QUERY never settles an order with a HELD payment (`NO_CHANGE`, `PAYMENT_HELD`) |

## 33. Payment settings (owner, 2026-12-02)

The owner, after the first real payment's callback was refused for its address: *make that IP
available and configurable in the portal*, and the waits with it. Migration `k_payment_settings`.

| Object | What |
|---|---|
| `payment_settings` (new) | One row (`id = true`). `callback_allowed_ips` (≤ 20; empty = the server's `JAMII_CALLBACK_ALLOWED_IPS`), `gateway_timeout_ms` (5 000–60 000; null = 15 000), `push_wait_seconds` (60–600; null = 180), `updated_by`, `updated_at` |
| `fn_get_payment_settings` (new) | The row, with the admin's name. The API and the worker read it every 30 seconds |
| `fn_admin_update_payment_settings` (new) | SUPER_ADMIN, reason required. Each address a single IPv4 or IPv6 address (no `/prefix`), written as Postgres writes it, repeats dropped; else JA422 `VALIDATION_FAILED`. Audit: `PAYMENT_SETTINGS_CHANGED` with before and after |

The portal's address list **replaces** the server's while it is not empty. A refused callback's address
is kept in Redis for a week (`payments:callback-refused-sources`, 20 at most) for the portal to show; it
is not in the database. Tests: `test/db/admin.db-spec.ts`, `authz.db-spec.ts`,
`test/payments-gateway.e2e-spec.ts`.

## 34. Receipts, sales summary and transactions (K6 P8, 2026-12-02)

The owner asked for a receipt, a seller's summary per day and a list of every order as it is placed.
Migration `k_shop_sales`, functions only. Tests in `test/db/orders.db-spec.ts`.

| Procedure | Change |
|---|---|
| `fn_get_orders` (changed) | New `p_from`, `p_to` (orders placed in [from, to)); returns `paid_at` and `paid_channel` (the newest SUCCEEDED attempt's channel). Dropped and created again: its arguments and columns changed. A seller already saw unpaid orders when asking for them; the app now does |
| `fn_get_shop_summary` (new) | `GET /me/sales`: the viewer's own shop (JA403 `NOT_A_SELLER`), from one Tanzanian day to another (both included, at most 93; else JA400 `VALIDATION_FAILED`), newest first, every day present: orders placed, orders paid (`paid_at`), SUCCEEDED payments settled and the money they brought (the gateway's amount, else the bill's), orders cancelled, orders delivered |

Receipts need no table: the API reads `fn_get_order` and `fn_get_payments` as the viewer and makes the
PDF itself (TRD §19.4).

## 35. The counter recount and foreign-key locks (2026-12-21)

CI's first run since 2026-11-01 hit a deadlock: a full `fn_maint_reconcile_counters('-infinity')` held
posts and waited for a user, while a like or comment in another test held that user and waited for a
post. An insert into `likes`, `comments`, `post_views` or `follows` takes `FOR KEY SHARE` on its user and
post through the foreign key, and the recount locked rows `FOR UPDATE`, which conflicts with it.
Migration `k_reconcile_no_key_lock`, functions only.

| Procedure | Change |
|---|---|
| `fn_maint_reconcile_counters` (changed) | Locks posts, then users, `FOR NO KEY UPDATE`: the lock its own counter `UPDATE`s take anyway, which a foreign-key check does not wait on. A concurrent like's `+1` still waits for the recount, so it is counted exactly once. |

Test: `test/db/maintenance.db-spec.ts` holds `FOR KEY SHARE` on a user and a post and runs the recount
with a 10-second `lock_timeout`; with `FOR UPDATE` it timed out.
