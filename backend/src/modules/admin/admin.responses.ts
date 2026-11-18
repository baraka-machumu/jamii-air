// Admin response schemas for the OpenAPI spec (Plan task 2.14). They describe exactly what
// AdminService.toPortal produces from the procedures' rows: camelCase columns, ISO dates, media
// keys turned into URLs (`…Url`). The admin e2e tests check real responses against these names.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

const S = { type: String, nullable: true } as const;
const N = { type: Number, nullable: true } as const;

// ── Shared nested items ───────────────────────────────────────

export class ReportRef {
  @ApiProperty() reportId!: string;
  @ApiProperty({ enum: ['OPEN', 'REVIEWING', 'RESOLVED', 'DISMISSED'] }) status!: string;
  @ApiProperty() reason!: string;
  @ApiPropertyOptional() reporterUsername?: string;
  @ApiPropertyOptional({ enum: ['USER', 'POST', 'COMMENT'] }) targetType?: string;
  @ApiProperty() createdAt!: string;
}

export class ModerationEntry {
  @ApiProperty({ example: 'HIDE_POST' }) action!: string;
  @ApiProperty(S) note!: string | null;
  @ApiProperty(S) adminName!: string | null;
  @ApiPropertyOptional(S) postId?: string | null;
  @ApiPropertyOptional(S) commentId?: string | null;
  @ApiPropertyOptional({ ...S, description: 'A room page: the room post it was about' }) roomPostId?: string | null;
  @ApiProperty() createdAt!: string;
}

export class AdminPostMedia {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['IMAGE', 'VIDEO'] }) kind!: string;
  @ApiProperty() status!: string;
  @ApiProperty(S) blurhash!: string | null;
  @ApiProperty({ ...S, description: 'IMAGE only' }) feedUrl!: string | null;
  @ApiProperty(S) thumbUrl!: string | null;
  @ApiProperty({ ...S, description: 'VIDEO only: the still before playback' }) posterUrl!: string | null;
  @ApiProperty({ ...S, description: 'VIDEO only: the 720p MP4 a moderator can play' }) videoUrl!: string | null;
  @ApiProperty({ ...N, description: 'VIDEO only' }) durationMs!: number | null;
  @ApiProperty(N) width!: number | null;
  @ApiProperty(N) height!: number | null;
}

// ── Dashboard ─────────────────────────────────────────────────

export class MetricPoint {
  @ApiProperty({ example: '2026-10-10' }) day!: string;
  @ApiProperty() value!: number;
}

export class AdminDashboard {
  @ApiProperty() openReports!: number;
  @ApiProperty(S) oldestOpenReportAt!: string | null;
  @ApiProperty() suspendedUsers!: number;
  @ApiProperty() invitesRemaining!: number;
  @ApiProperty() registeredUsers!: number;
  @ApiProperty({
    description: 'Daily series per KPI (camelCase names: registeredUsers, newSignups, dau, posts, likes, comments, follows, '
      + 'retentionD1, retentionD7, retentionD30, newUserFollowPct, newUserPostPct)',
    type: 'object', additionalProperties: { type: 'array', items: { $ref: '#/components/schemas/MetricPoint' } },
  })
  metrics!: Record<string, MetricPoint[]>;
}

// ── Reports ───────────────────────────────────────────────────

export class AdminReportItem {
  @ApiProperty() reportId!: string;
  @ApiProperty() status!: string;
  @ApiProperty({ enum: ['USER', 'POST', 'COMMENT', 'STORY', 'MESSAGE', 'ROOM', 'ROOM_POST', 'PRODUCT'] }) targetType!: string;
  @ApiProperty() reason!: string;
  @ApiProperty(S) details!: string | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty() reporterId!: string;
  @ApiProperty() reporterUsername!: string;
  @ApiProperty() reportedUserId!: string;
  @ApiProperty() reportedUsername!: string;
  @ApiProperty() reportedUserStatus!: string;
  @ApiProperty(S) targetPostId!: string | null;
  @ApiProperty(S) targetCommentId!: string | null;
  @ApiProperty(S) targetStoryId!: string | null;
  @ApiProperty(S) targetMessageId!: string | null;
  @ApiProperty(S) targetRoomId!: string | null;
  @ApiProperty(S) targetRoomPostId!: string | null;
  @ApiProperty(S) targetProductId!: string | null;
  @ApiProperty({ ...S, description: 'Caption, comment excerpt, story or message text, room name, room post text or product name' }) targetPreview!: string | null;
  @ApiProperty(S) targetThumbUrl!: string | null;
  @ApiProperty() openReportsOnTarget!: number;
}

export class AdminReportPage {
  @ApiProperty({ type: [AdminReportItem] }) items!: AdminReportItem[];
  @ApiProperty(S) nextCursor!: string | null;
}

/** One message before a reported one (BR-CH-08). */
export class ReportMessageContext {
  @ApiProperty() messageId!: string;
  @ApiProperty() senderUsername!: string;
  @ApiProperty() kind!: string;
  @ApiProperty(S) body!: string | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty() deleted!: boolean;
}

export class ReportTarget {
  @ApiPropertyOptional() postId?: string;
  @ApiPropertyOptional() commentId?: string;
  @ApiPropertyOptional() storyId?: string;
  @ApiPropertyOptional() messageId?: string;
  @ApiPropertyOptional() conversationId?: string;
  @ApiPropertyOptional({ type: [ReportMessageContext], description: 'A message: the 10 before it in that chat, oldest first — never more (BR-CH-08)' })
  context?: ReportMessageContext[];
  @ApiPropertyOptional() userId?: string;
  @ApiPropertyOptional() status?: string;
  @ApiPropertyOptional(S) caption?: string | null;
  @ApiPropertyOptional({ ...S, description: 'A comment, message or room post; null for a photo without text' }) body?: string | null;
  @ApiPropertyOptional({ ...S, description: 'A story\'s text' }) text?: string | null;
  @ApiPropertyOptional({ description: 'A story\'s media kind (IMAGE, VIDEO); a message\'s or a room post\'s kind' }) kind?: string;
  @ApiPropertyOptional(S) bio?: string | null;
  @ApiPropertyOptional() postCount?: number;
  @ApiPropertyOptional(S) feedUrl?: string | null;
  @ApiPropertyOptional(S) thumbUrl?: string | null;
  @ApiPropertyOptional({ ...S, description: 'A story video\'s 720p MP4' }) videoUrl?: string | null;
  @ApiPropertyOptional() createdAt?: string;
  @ApiPropertyOptional({ ...S, description: 'When a story ends (or ended)' }) expiresAt?: string | null;
  @ApiPropertyOptional(S) hiddenAt?: string | null;
  @ApiPropertyOptional(S) deletedAt?: string | null;
  // A room or a room post (BR-UD-09).
  @ApiPropertyOptional() roomId?: string;
  @ApiPropertyOptional() roomPostId?: string;
  @ApiPropertyOptional({ description: 'A room post: the room it is in' }) roomName?: string;
  @ApiPropertyOptional({ description: 'A room\'s name' }) name?: string;
  @ApiPropertyOptional(S) about?: string | null;
  @ApiPropertyOptional() topic?: string;
  @ApiPropertyOptional() memberCount?: number;
  @ApiPropertyOptional() isListed?: boolean;
  @ApiPropertyOptional(S) avatarUrl?: string | null;
  @ApiPropertyOptional(S) closedAt?: string | null;
  @ApiPropertyOptional(S) closedReason?: string | null;
  @ApiPropertyOptional(S) hiddenReason?: string | null;
  @ApiPropertyOptional({ type: 'array', items: { type: 'object' }, description: 'A room post\'s photos or video' }) media?: object[];
  @ApiPropertyOptional({ type: 'object', nullable: true, additionalProperties: true, description: 'A room post\'s poll, with its votes' }) poll?: object | null;
  // A product (BR-SH-15): name, status, hiddenAt, hiddenReason, deletedAt and media as above.
  @ApiPropertyOptional() productId?: string;
  @ApiPropertyOptional() category?: string;
  @ApiPropertyOptional(S) description?: string | null;
  @ApiPropertyOptional() priceTzs?: number;
  @ApiPropertyOptional() shopName?: string;
  @ApiPropertyOptional({ type: 'array', items: { type: 'object' }, description: 'A product\'s options: id, label, stock' }) options?: object[];
}

export class AdminReportDetail {
  @ApiProperty() reportId!: string;
  @ApiProperty() status!: string;
  @ApiProperty() targetType!: string;
  @ApiProperty() reason!: string;
  @ApiProperty(S) details!: string | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty(S) resolvedAt!: string | null;
  @ApiProperty(S) resolvedByName!: string | null;
  @ApiProperty() reporterId!: string;
  @ApiProperty() reporterUsername!: string;
  @ApiProperty() reportedUserId!: string;
  @ApiProperty() reportedUsername!: string;
  @ApiProperty(S) reportedDisplayName!: string | null;
  @ApiProperty() reportedUserStatus!: string;
  @ApiProperty(S) reportedAvatarUrl!: string | null;
  @ApiProperty({ type: ReportTarget, description: 'Post (with image), comment, story (with media, kept while the report is open), message, room, room post, product or user — including hidden or deleted content' }) target!: ReportTarget;
  @ApiProperty({ type: [ReportRef], nullable: true }) otherReports!: ReportRef[] | null;
  @ApiProperty({ type: [ModerationEntry], nullable: true }) userHistory!: ModerationEntry[] | null;
}

export class ReportState {
  @ApiProperty() reportId!: string;
  @ApiProperty() status!: string;
}

// ── Users ─────────────────────────────────────────────────────

export class AdminUserItem {
  @ApiProperty() userId!: string;
  @ApiProperty() username!: string;
  @ApiProperty(S) displayName!: string | null;
  @ApiProperty() email!: string;
  @ApiProperty({ enum: ['ACTIVE', 'SUSPENDED', 'PENDING_DELETION'] }) status!: string;
  @ApiProperty(S) avatarUrl!: string | null;
  @ApiProperty() postCount!: number;
  @ApiProperty() followerCount!: number;
  @ApiProperty() openReports!: number;
  @ApiProperty(S) lastActiveAt!: string | null;
  @ApiProperty() createdAt!: string;
}

export class AdminUserPage {
  @ApiProperty({ type: [AdminUserItem] }) items!: AdminUserItem[];
  @ApiProperty(S) nextCursor!: string | null;
}

export class AdminRecentPost {
  @ApiProperty() postId!: string;
  @ApiProperty() status!: string;
  @ApiProperty(S) caption!: string | null;
  @ApiProperty(S) thumbUrl!: string | null;
  @ApiProperty() likeCount!: number;
  @ApiProperty() commentCount!: number;
  @ApiProperty() createdAt!: string;
}

export class AdminUserDetail {
  @ApiProperty() userId!: string;
  @ApiProperty() username!: string;
  @ApiProperty(S) displayName!: string | null;
  @ApiProperty(S) bio!: string | null;
  @ApiProperty() email!: string;
  @ApiProperty() status!: string;
  @ApiProperty({ ...S, description: '320 px' }) avatarUrl!: string | null;
  @ApiProperty() locale!: string;
  @ApiProperty() postCount!: number;
  @ApiProperty() followerCount!: number;
  @ApiProperty() followingCount!: number;
  @ApiProperty(S) inviteCode!: string | null;
  @ApiProperty(S) suspendedAt!: string | null;
  @ApiProperty(S) deletionRequestedAt!: string | null;
  @ApiProperty(S) lastActiveAt!: string | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty() reportsFiled!: number;
  @ApiProperty({ description: 'Signed-in devices (live refresh-token families)' }) activeSessions!: number;
  @ApiProperty({ type: [AdminRecentPost], nullable: true, description: 'Any status, hidden ones badged' }) recentPosts!: AdminRecentPost[] | null;
  @ApiProperty({ type: [ReportRef], nullable: true }) reportsAgainst!: ReportRef[] | null;
  @ApiProperty({ type: [ModerationEntry], nullable: true }) moderationHistory!: ModerationEntry[] | null;
  @ApiProperty({ description: 'A private account (BR-PR-06); moderators still see all of it' }) isPrivate!: boolean;
  @ApiProperty({ description: 'The verified mark (BR-UD-11): set here only' }) isVerified!: boolean;
}

export class UserState {
  @ApiProperty() userId!: string;
  @ApiProperty({ enum: ['ACTIVE', 'SUSPENDED', 'PENDING_DELETION'] }) status!: string;
}

export class RevokedSessions {
  @ApiProperty() revokedSessions!: number;
}

// ── Content ───────────────────────────────────────────────────

export class AdminPost {
  @ApiProperty() postId!: string;
  @ApiProperty({ enum: ['PROCESSING', 'PUBLISHED', 'FAILED', 'HIDDEN', 'DELETED'] }) status!: string;
  @ApiProperty(S) caption!: string | null;
  @ApiProperty() likeCount!: number;
  @ApiProperty() commentCount!: number;
  @ApiProperty({ description: 'Ocean views, once per person (BR-OC-04); 0 for a photo post' }) viewCount!: number;
  @ApiProperty() createdAt!: string;
  @ApiProperty(S) publishedAt!: string | null;
  @ApiProperty(S) hiddenAt!: string | null;
  @ApiProperty(S) deletedAt!: string | null;
  @ApiProperty() authorId!: string;
  @ApiProperty() authorUsername!: string;
  @ApiProperty() authorStatus!: string;
  @ApiProperty({ type: [AdminPostMedia], nullable: true }) media!: AdminPostMedia[] | null;
  @ApiProperty({ type: [ReportRef], nullable: true }) reports!: ReportRef[] | null;
  @ApiProperty({ type: [ModerationEntry], nullable: true }) moderationHistory!: ModerationEntry[] | null;
}

export class PostState {
  @ApiProperty() postId!: string;
  @ApiProperty({ enum: ['PUBLISHED', 'HIDDEN'] }) status!: string;
}

export class CommentState {
  @ApiProperty() commentId!: string;
  @ApiProperty() hidden!: boolean;
}

/** BR-CH-08: a removed message is deleted for both people. */
export class MessageState {
  @ApiProperty() messageId!: string;
  @ApiProperty() conversationId!: string;
  @ApiProperty() senderId!: string;
}

/** BR-ST-08: a removed story is HIDDEN for every app user. */
// ── Udaku rooms (BR-UD-09, BR-UD-11, App Flow §16.11) ─────────

export class AdminRoomItem {
  @ApiProperty() roomId!: string;
  @ApiProperty() name!: string;
  @ApiProperty() topic!: string;
  @ApiProperty(S) avatarUrl!: string | null;
  @ApiProperty() isListed!: boolean;
  @ApiProperty() isVerified!: boolean;
  @ApiProperty() memberCount!: number;
  @ApiProperty() postCount!: number;
  @ApiProperty(S) closedAt!: string | null;
  @ApiProperty(S) deletedAt!: string | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty() hostId!: string;
  @ApiProperty() hostUsername!: string;
  @ApiProperty({ description: 'Open reports on the room or any of its posts' }) openReports!: number;
}

export class AdminRoomPage {
  @ApiProperty({ type: [AdminRoomItem] }) items!: AdminRoomItem[];
  @ApiProperty(S) nextCursor!: string | null;
}

export class AdminRoomPost {
  @ApiProperty() roomPostId!: string;
  @ApiProperty({ enum: ['TEXT', 'PHOTO', 'VIDEO', 'POLL'] }) kind!: string;
  @ApiProperty(S) body!: string | null;
  @ApiProperty({ enum: ['PROCESSING', 'PUBLISHED', 'FAILED', 'HIDDEN', 'DELETED'] }) status!: string;
  @ApiProperty() reactionCount!: number;
  @ApiProperty() viewCount!: number;
  @ApiProperty() createdAt!: string;
  @ApiProperty(S) hiddenAt!: string | null;
  @ApiProperty(S) hiddenReason!: string | null;
  @ApiProperty(S) deletedAt!: string | null;
  @ApiProperty({ type: 'array', items: { type: 'object' }, description: 'feedUrl, thumbUrl, posterUrl, videoUrl per item' }) media!: object[];
  @ApiProperty({ type: 'object', nullable: true, additionalProperties: true, description: 'POLL: options with their votes' }) poll!: object | null;
}

export class AdminRoomDetail {
  @ApiProperty() roomId!: string;
  @ApiProperty() name!: string;
  @ApiProperty(S) about!: string | null;
  @ApiProperty() topic!: string;
  @ApiProperty({ ...S, description: '320 px' }) avatarUrl!: string | null;
  @ApiProperty() isListed!: boolean;
  @ApiProperty() isVerified!: boolean;
  @ApiProperty() memberCount!: number;
  @ApiProperty() postCount!: number;
  @ApiProperty(S) closedAt!: string | null;
  @ApiProperty(S) closedReason!: string | null;
  @ApiProperty(S) deletedAt!: string | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty() hostId!: string;
  @ApiProperty() hostUsername!: string;
  @ApiProperty(S) hostDisplayName!: string | null;
  @ApiProperty() hostStatus!: string;
  @ApiProperty() hostIsVerified!: boolean;
  @ApiProperty({ type: [AdminRoomPost], description: 'The latest 50, any state' }) posts!: AdminRoomPost[];
  @ApiProperty({ type: 'array', items: { type: 'object' }, description: 'Open reports on the room or its posts' }) openReports!: object[];
  @ApiProperty({ type: [ModerationEntry] }) moderationHistory!: ModerationEntry[];
}

export class RoomState {
  @ApiProperty() roomId!: string;
  @ApiProperty() closed!: boolean;
}

export class RoomPostState {
  @ApiProperty() roomPostId!: string;
  @ApiProperty({ enum: ['PUBLISHED', 'HIDDEN'] }) status!: string;
}

export class RoomVerifiedState {
  @ApiProperty() roomId!: string;
  @ApiProperty() isVerified!: boolean;
}

export class UserVerifiedState {
  @ApiProperty() userId!: string;
  @ApiProperty() isVerified!: boolean;
}

// ── Seller applications (BR-SH-02/03, NFR-11, App Flow §16.11) ──

export class AdminSellerApplicationItem {
  @ApiProperty() applicationId!: string;
  @ApiProperty({ enum: ['PENDING', 'APPROVED', 'REJECTED'] }) status!: string;
  @ApiProperty() shopName!: string;
  @ApiProperty() category!: string;
  @ApiProperty() region!: string;
  @ApiProperty() createdAt!: string;
  @ApiProperty(S) reviewedAt!: string | null;
  @ApiProperty() userId!: string;
  @ApiProperty() username!: string;
  @ApiProperty(S) displayName!: string | null;
  @ApiProperty(S) avatarUrl!: string | null;
  @ApiProperty() userStatus!: string;
  @ApiProperty({ description: 'When the account was made: a new one is a reason to look closer' }) accountCreatedAt!: string;
  @ApiProperty() reportsAgainst!: number;
  @ApiProperty({ description: 'Approved and since suspended' }) suspended!: boolean;
}

export class AdminSellerApplicationPage {
  @ApiProperty({ type: [AdminSellerApplicationItem] }) items!: AdminSellerApplicationItem[];
  @ApiProperty(S) nextCursor!: string | null;
}

export class AdminSellerApplication {
  @ApiProperty() applicationId!: string;
  @ApiProperty({ enum: ['PENDING', 'APPROVED', 'REJECTED'] }) status!: string;
  @ApiProperty() shopName!: string;
  @ApiProperty() category!: string;
  @ApiProperty(S) about!: string | null;
  @ApiProperty() region!: string;
  @ApiProperty({ enum: ['MPESA', 'MIXX', 'AIRTEL_MONEY'] }) payoutNetwork!: string;
  @ApiProperty() payoutMsisdn!: string;
  @ApiProperty({ description: 'The name on the ID' }) legalName!: string;
  @ApiProperty({ ...S, description: 'The NIDA number’s last four digits; the number itself is never returned' }) nidaLast4!: string | null;
  @ApiProperty({ description: 'Show ID photo asks for a short-lived link, and is audit-logged' }) hasIdPhoto!: boolean;
  @ApiProperty({ ...S, description: 'The Lipa merchant account the API signed in to (K6a.2); null for applications sent before it' }) lipaCode!: string | null;
  @ApiProperty({ ...S, description: 'Its display name on Lipa' }) lipaName!: string | null;
  @ApiProperty({ ...S, description: 'Its TIN; deleted on rejection' }) lipaTin!: string | null;
  @ApiProperty({ ...S, description: 'When the API signed in to it' }) lipaVerifiedAt!: string | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty(S) reviewedAt!: string | null;
  @ApiProperty(S) reviewedByName!: string | null;
  @ApiProperty({ ...S, description: 'A rejection’s reason, as the applicant reads it' }) reason!: string | null;
  @ApiProperty() userId!: string;
  @ApiProperty() username!: string;
  @ApiProperty(S) displayName!: string | null;
  @ApiProperty(S) avatarUrl!: string | null;
  @ApiProperty() userStatus!: string;
  @ApiProperty() accountCreatedAt!: string;
  @ApiProperty() postCount!: number;
  @ApiProperty() followerCount!: number;
  @ApiProperty() reportsAgainst!: number;
  @ApiProperty(S) sellerSuspendedAt!: string | null;
  @ApiProperty(S) sellerSuspendedReason!: string | null;
  @ApiProperty({ type: 'array', items: { type: 'object' }, description: 'The applicant’s earlier applications' }) earlier!: object[];
}

export class SellerIdPhoto {
  @ApiProperty({ ...S, description: 'A presigned link valid 5 minutes; null while the photo is still processing' }) url!: string | null;
}

export class SellerApplicationDecision {
  @ApiProperty() applicationId!: string;
  @ApiProperty({ enum: ['APPROVED', 'REJECTED'] }) status!: string;
  @ApiProperty() userId!: string;
  @ApiProperty() notificationId!: string;
}

export class SellerState {
  @ApiProperty() userId!: string;
  @ApiProperty() suspended!: boolean;
}

// ── Products (BR-SH-15, App Flow §16.11) ──

export class AdminProductItem {
  @ApiProperty() productId!: string;
  @ApiProperty() name!: string;
  @ApiProperty() category!: string;
  @ApiProperty() priceTzs!: number;
  @ApiProperty({ enum: ['ACTIVE', 'PAUSED', 'DELETED'] }) status!: string;
  @ApiProperty(S) hiddenAt!: string | null;
  @ApiProperty({ type: 'object', nullable: true, additionalProperties: true, description: 'feedUrl, thumbUrl, blurhash of the first ready photo' }) cover!: object | null;
  @ApiProperty() sellerId!: string;
  @ApiProperty() sellerUsername!: string;
  @ApiProperty() shopName!: string;
  @ApiProperty({ description: 'The shop is suspended: none of its products are on sale' }) sellerSuspended!: boolean;
  @ApiProperty() openReports!: number;
  @ApiProperty() createdAt!: string;
}

export class AdminProductPage {
  @ApiProperty({ type: [AdminProductItem] }) items!: AdminProductItem[];
  @ApiProperty(S) nextCursor!: string | null;
}

export class AdminProduct {
  @ApiProperty() productId!: string;
  @ApiProperty() name!: string;
  @ApiProperty() category!: string;
  @ApiProperty(S) description!: string | null;
  @ApiProperty() priceTzs!: number;
  @ApiProperty() pickupAllowed!: boolean;
  @ApiProperty({ enum: ['ACTIVE', 'PAUSED', 'DELETED'] }) status!: string;
  @ApiProperty(S) hiddenAt!: string | null;
  @ApiProperty({ ...S, description: 'What the seller reads in My shop' }) hiddenReason!: string | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty() updatedAt!: string;
  @ApiProperty(S) deletedAt!: string | null;
  @ApiProperty({ type: 'array', items: { type: 'object' }, description: 'Every photo: id, status, blurhash, feedUrl, thumbUrl, size' }) media!: object[];
  @ApiProperty({ type: 'array', items: { type: 'object' }, description: 'id, label, stock' }) options!: object[];
  @ApiProperty() sellerId!: string;
  @ApiProperty() sellerUsername!: string;
  @ApiProperty(S) sellerDisplayName!: string | null;
  @ApiProperty(S) sellerAvatarUrl!: string | null;
  @ApiProperty() sellerStatus!: string;
  @ApiProperty() shopName!: string;
  @ApiProperty() shopRegion!: string;
  @ApiProperty() deliveryFeeTzs!: number;
  @ApiProperty(S) sellerSuspendedAt!: string | null;
  @ApiProperty(S) sellerSuspendedReason!: string | null;
  @ApiProperty({ type: 'array', items: { type: 'object' }, description: 'Open reports on the product' }) reports!: object[];
  @ApiProperty({ type: [ModerationEntry] }) history!: ModerationEntry[];
}

export class ProductHiddenState {
  @ApiProperty() productId!: string;
  @ApiProperty() hidden!: boolean;
}

export class StoryState {
  @ApiProperty() storyId!: string;
  @ApiProperty({ enum: ['HIDDEN'] }) status!: string;
}

// ── Invites, audit, admins ────────────────────────────────────

export class InviteUse {
  @ApiProperty() userId!: string;
  @ApiProperty() username!: string;
  @ApiProperty() status!: string;
  @ApiProperty({ description: 'Registered at' }) createdAt!: string;
}

export class InviteItem {
  @ApiProperty() inviteId!: string;
  @ApiProperty({ example: 'A1B2-C3D4-E5F6' }) code!: string;
  @ApiProperty({ enum: ['ACTIVE', 'USED_UP', 'EXPIRED', 'REVOKED'] }) state!: string;
  @ApiProperty() maxUses!: number;
  @ApiProperty() useCount!: number;
  @ApiProperty(S) expiresAt!: string | null;
  @ApiProperty(S) revokedAt!: string | null;
  @ApiProperty(S) createdByName!: string | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty({ type: [InviteUse], description: 'Accounts registered with this code' }) usedBy!: InviteUse[];
}

export class InvitePage {
  @ApiProperty({ type: [InviteItem] }) items!: InviteItem[];
  @ApiProperty(S) nextCursor!: string | null;
}

export class CreatedInvite {
  @ApiProperty() inviteId!: string;
  @ApiProperty({ example: 'A1B2-C3D4-E5F6' }) code!: string;
  @ApiProperty() maxUses!: number;
  @ApiProperty(S) expiresAt!: string | null;
}

export class RevokedInvite {
  @ApiProperty() inviteId!: string;
  @ApiProperty() revokedAt!: string;
}

export class AuditEntry {
  @ApiProperty() entryId!: string;
  @ApiProperty({ enum: ['MODERATION', 'ADMIN'], description: 'moderation_actions or admin_audit_log' }) source!: string;
  @ApiProperty({ example: 'SUSPEND_USER' }) action!: string;
  @ApiProperty(S) adminId!: string | null;
  @ApiProperty(S) adminName!: string | null;
  @ApiProperty(S) targetType!: string | null;
  @ApiProperty(S) targetId!: string | null;
  @ApiProperty(S) note!: string | null;
  @ApiProperty({ type: 'object', nullable: true, additionalProperties: true }) details!: Record<string, unknown> | null;
  @ApiProperty() createdAt!: string;
}

export class AuditPage {
  @ApiProperty({ type: [AuditEntry] }) items!: AuditEntry[];
  @ApiProperty(S) nextCursor!: string | null;
}

export class AdminAccount {
  @ApiProperty() adminId!: string;
  @ApiProperty() email!: string;
  @ApiProperty() displayName!: string;
  @ApiProperty({ enum: ['SUPER_ADMIN', 'MODERATOR'] }) role!: string;
  @ApiProperty({ enum: ['ACTIVE', 'DISABLED'] }) status!: string;
  @ApiProperty() totpEnabled!: boolean;
  @ApiProperty() locked!: boolean;
  @ApiProperty(S) lastLoginAt!: string | null;
  @ApiProperty() createdAt!: string;
}

export class AdminAccountList {
  @ApiProperty({ type: [AdminAccount] }) items!: AdminAccount[];
}

export class AdminAccountState {
  @ApiProperty() adminId!: string;
  @ApiProperty() role!: string;
  @ApiProperty() status!: string;
  @ApiProperty() locked!: boolean;
}
