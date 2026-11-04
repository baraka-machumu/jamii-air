// Udaku rooms (Kidili K4.3, BR-UD-01…11). Rules live in the procedures (Schema §26); this layer
// checks uploads exist (MD-02), shapes responses (camelCase, media URLs, share links), enqueues
// media after the create call commits (SP-09) and queues the members' push for a post published
// at once. A photo or video post's push is queued by the media worker when it publishes.
import { Injectable } from '@nestjs/common';
import type { InputJsonObject } from '@prisma/client/runtime/client';
import { ApiError } from '../../common/errors/api-error.js';
import { idempotency } from '../../common/idempotency/idempotency-key.js';
import { clampLimit, decodeCursor, type Page, toPage } from '../../common/pagination/cursor.js';
import {
  type MyRoomRow, type RoomCardRow, type RoomMemberAction, type RoomPostRow, type RoomRow, RoomsProcedures,
} from '../../infrastructure/db-procedures/rooms.procedures.js';
import { MediaJobs, NotificationJobs } from '../../infrastructure/queue/queue.module.js';
import { MediaUrls } from '../../infrastructure/storage/media-urls.js';
import { ShareLinks } from '../links/share-links.js';
import { MediaService } from '../media/media.service.js';
import type { PostMedia } from '../posts/posts.dto.js';
import type {
  CreatedRoomPost, CreateRoomDto, CreateRoomPostDto, DiscoverRoomsQuery, JoinState, MyRoom, Room, RoomCard,
  RoomMember, RoomMemberState, RoomPoll, RoomPost, RoomReactionCounts, RoomReactionState, RoomReadState, UdakuCounts,
  UpdateRoomDto,
} from './rooms.dto.js';
import type { MuteState } from '../chat/chat.dto.js';

/** One element of the `media` jsonb fn__room_post_media builds (the feed's shape). */
interface MediaJson {
  id: string;
  kind: string;
  blurhash: string | null;
  feedKey: string | null;
  thumbKey: string | null;
  videoKey: string | null;
  posterKey: string | null;
  durationMs: number | null;
  width: number | null;
  height: number | null;
}

/** Rooms to join are ordered by members, not time: their cursor carries the count. */
const DISCOVER_CURSOR = /^r1\|(\d{1,10})\|([0-9a-f-]{36})$/i;

@Injectable()
export class RoomsService {
  constructor(
    private readonly procedures: RoomsProcedures,
    private readonly urls: MediaUrls,
    private readonly links: ShareLinks,
    private readonly media: MediaService,
    private readonly mediaJobs: MediaJobs,
    private readonly notifications: NotificationJobs,
  ) {}

  async create(viewerId: string, dto: CreateRoomDto): Promise<Room> {
    if (dto.avatarMediaId) await this.media.assertUploaded(viewerId, dto.avatarMediaId);
    const created = await this.procedures.create(viewerId, dto.name, dto.about ?? null, dto.topic, dto.isListed ?? true, dto.avatarMediaId ?? null);
    for (const mediaId of created.avatarToProcess) await this.mediaJobs.process(mediaId);
    return this.get(viewerId, created.roomId);
  }

  async update(viewerId: string, roomId: string, dto: UpdateRoomDto): Promise<Room> {
    if (dto.avatarMediaId) await this.media.assertUploaded(viewerId, dto.avatarMediaId);
    // Only the keys sent change (null clears about and the photo), as PATCH /me.
    const patch: Record<string, string | boolean | null> = {};
    for (const key of ['name', 'about', 'topic', 'isListed', 'avatarMediaId'] as const) {
      if (dto[key] !== undefined) patch[key] = dto[key];
    }
    const updated = await this.procedures.update(viewerId, roomId, patch as InputJsonObject);
    for (const mediaId of updated.avatarToProcess) await this.mediaJobs.process(mediaId);
    return this.get(viewerId, roomId);
  }

  delete(viewerId: string, roomId: string): Promise<void> {
    return this.procedures.delete(viewerId, roomId);
  }

  async get(viewerId: string, roomId: string): Promise<Room> {
    return this.toRoom(await this.procedures.get(viewerId, roomId));
  }

  async mine(viewerId: string, cursor?: string, limit?: number): Promise<Page<MyRoom>> {
    const size = clampLimit(limit);
    const rows = await this.procedures.mine(viewerId, decodeCursor(cursor), size);
    return toPage(rows, size, (r) => ({ time: r.sort_at!, id: r.room_id! }), (r) => this.toMyRoom(r));
  }

  async discover(viewerId: string, q: DiscoverRoomsQuery): Promise<Page<RoomCard>> {
    const size = clampLimit(q.limit);
    const rows = await this.procedures.toJoin(viewerId, q.topic ?? null, q.q?.trim() || null, decodeDiscoverCursor(q.cursor), size);
    const kept = rows.slice(0, size);
    const last = kept.at(-1);
    return {
      items: kept.map((r) => this.toCard(r)),
      nextCursor: rows.length > size && last ? Buffer.from(`r1|${last.member_count}|${last.room_id}`).toString('base64url') : null,
    };
  }

  counts(viewerId: string): Promise<UdakuCounts> {
    return this.procedures.counts(viewerId);
  }

  join(viewerId: string, roomId: string, joined: boolean): Promise<JoinState> {
    return this.procedures.join(viewerId, roomId, joined);
  }

  setMuted(viewerId: string, roomId: string, muted: boolean): Promise<MuteState> {
    return this.procedures.setMuted(viewerId, roomId, muted);
  }

  markRead(viewerId: string, roomId: string, upTo: string | undefined): Promise<RoomReadState> {
    return this.procedures.markRead(viewerId, roomId, upTo ?? null);
  }

  async createPost(viewerId: string, roomId: string, dto: CreateRoomPostDto, idempotencyKey: string | undefined): Promise<CreatedRoomPost> {
    const post = { kind: dto.kind, body: dto.body ?? null, mediaIds: dto.mediaIds ?? [], pollOptions: dto.pollOptions ?? [] };
    const { key, requestHash } = idempotency(idempotencyKey, { roomId, ...post });
    for (const mediaId of post.mediaIds) await this.media.assertUploaded(viewerId, mediaId);

    const created = await this.procedures.createPost(viewerId, roomId, post, key, requestHash);
    // After commit (SP-09). A replay enqueues nothing; a lost media job is requeued by maintenance.
    for (const mediaId of created.mediaToProcess) await this.mediaJobs.process(mediaId);
    if (created.published) await this.notifications.pushRoomPost(created.roomPostId);
    return { id: created.roomPostId, status: created.status };
  }

  async posts(viewerId: string, roomId: string, cursor?: string, limit?: number): Promise<Page<RoomPost>> {
    const size = clampLimit(limit);
    const rows = await this.procedures.posts(viewerId, roomId, decodeCursor(cursor)?.id ?? null, size);
    // Post ids are UUIDv7: the procedure pages by id alone; the time only fills the shared cursor format.
    return toPage(rows, size, (r) => ({ time: r.created_at!, id: r.room_post_id! }), (r) => this.toPost(r));
  }

  deletePost(viewerId: string, roomPostId: string): Promise<void> {
    return this.procedures.deletePost(viewerId, roomPostId);
  }

  async setReaction(viewerId: string, roomPostId: string, reaction: string | null): Promise<RoomReactionState> {
    const row = await this.procedures.setReaction(viewerId, roomPostId, reaction);
    return {
      myReaction: row.my_reaction, reactionCount: row.reaction_count ?? 0,
      reactionCounts: (row.reaction_counts ?? {}) as RoomReactionCounts,
    };
  }

  async vote(viewerId: string, roomPostId: string, optionId: string): Promise<RoomPoll> {
    return (await this.procedures.vote(viewerId, roomPostId, optionId)) as unknown as RoomPoll;
  }

  async members(viewerId: string, roomId: string, banned: boolean, cursor?: string, limit?: number): Promise<Page<RoomMember>> {
    const size = clampLimit(limit);
    const rows = await this.procedures.members(viewerId, roomId, banned, decodeCursor(cursor), size);
    return toPage(rows, size, (r) => ({ time: r.since!, id: r.user_id! }), (r) => ({
      user: {
        id: r.user_id!, username: r.username!, displayName: r.display_name,
        avatarUrl: this.urls.of(r.avatar_key), isVerified: r.is_verified ?? false,
      },
      isHost: r.is_host ?? false,
      since: r.since!.toISOString(),
    }));
  }

  setMember(viewerId: string, roomId: string, userId: string, action: RoomMemberAction): Promise<RoomMemberState> {
    return this.procedures.setMember(viewerId, roomId, userId, action);
  }

  private toRoom(r: RoomRow): Room {
    return {
      id: r.room_id!,
      name: r.name!,
      about: r.about,
      topic: r.topic!,
      avatarUrl: this.urls.of(r.avatar_s_key),
      avatarLargeUrl: this.urls.of(r.avatar_m_key),
      isListed: r.is_listed ?? true,
      isVerified: r.is_verified ?? false,
      memberCount: r.member_count ?? 0,
      postCount: r.post_count ?? 0,
      closed: r.closed ?? false,
      closedReason: r.closed_reason,
      host: {
        id: r.host_id!, username: r.host_username!, displayName: r.host_display_name,
        avatarUrl: this.urls.of(r.host_avatar_key), isVerified: r.host_is_verified ?? false,
      },
      isHost: r.is_host ?? false,
      isMember: r.is_member ?? false,
      muted: r.muted ?? false,
      unreadCount: r.unread_count ?? 0,
      shareUrl: this.links.room(r.room_id!),
      createdAt: r.created_at!.toISOString(),
    };
  }

  private toMyRoom(r: MyRoomRow): MyRoom {
    return {
      id: r.room_id!,
      name: r.name!,
      avatarUrl: this.urls.of(r.avatar_s_key),
      isVerified: r.is_verified ?? false,
      memberCount: r.member_count ?? 0,
      isHost: r.is_host ?? false,
      muted: r.muted ?? false,
      closed: r.closed ?? false,
      lastPostKind: r.last_post_kind,
      lastPostPreview: r.last_post_preview,
      lastPostAt: r.last_post_at?.toISOString() ?? null,
      unreadCount: r.unread_count ?? 0,
    };
  }

  private toCard(r: RoomCardRow): RoomCard {
    return {
      id: r.room_id!,
      name: r.name!,
      about: r.about,
      topic: r.topic!,
      avatarUrl: this.urls.of(r.avatar_s_key),
      isVerified: r.is_verified ?? false,
      memberCount: r.member_count ?? 0,
      lastPostAt: r.last_post_at?.toISOString() ?? null,
      host: { id: r.host_id!, username: r.host_username!, displayName: r.host_display_name },
    };
  }

  private toPost(r: RoomPostRow): RoomPost {
    return {
      id: r.room_post_id!,
      kind: r.kind!,
      body: r.body,
      status: r.status!,
      media: ((r.media ?? []) as unknown as MediaJson[]).map((m): PostMedia => ({
        id: m.id,
        kind: m.kind,
        blurhash: m.blurhash,
        url: this.urls.of(m.kind === 'VIDEO' ? m.videoKey : m.feedKey),
        thumbUrl: this.urls.of(m.thumbKey),
        posterUrl: this.urls.of(m.posterKey),
        durationMs: m.durationMs,
        width: m.width,
        height: m.height,
      })),
      poll: (r.poll ?? null) as unknown as RoomPoll | null,
      reactionCount: r.reaction_count ?? 0,
      reactionCounts: (r.reaction_counts ?? {}) as RoomReactionCounts,
      myReaction: r.my_reaction,
      viewCount: r.view_count ?? 0,
      hiddenReason: r.hidden_reason,
      createdAt: (r.published_at ?? r.created_at)!.toISOString(),
    };
  }
}

/** `?cursor=` of Rooms to join; anything malformed is 400 INVALID_CURSOR. */
function decodeDiscoverCursor(value: string | undefined): { count: number; id: string } | undefined {
  if (!value) return undefined;
  const match = /^[A-Za-z0-9_-]{1,200}$/.test(value) ? DISCOVER_CURSOR.exec(Buffer.from(value, 'base64url').toString('utf8')) : null;
  if (!match) throw new ApiError(400, 'INVALID_CURSOR');
  return { count: Number(match[1]), id: match[2] };
}

