// One-to-one chat (Kidili K5.3; BR-CH-01…10). Rules live in the procedures (Schema §25); this
// layer checks uploads (MD-02), shapes responses, signs the private photo links, enqueues photo
// processing and the push after the call commits (SP-09), and publishes the live events
// (TRD §19.2) — sending itself is REST, so a send is retry-safe by its client id.
import { Injectable } from '@nestjs/common';
import { ApiError } from '../../common/errors/api-error.js';
import { clampLimit, decodeCursor, type Page, toPage } from '../../common/pagination/cursor.js';
import { ChatProcedures, type ChatHeadRow, type ConversationRow, type MessageRow } from '../../infrastructure/db-procedures/chat.procedures.js';
import { MediaJobs, NotificationJobs } from '../../infrastructure/queue/queue.module.js';
import { MediaUrls } from '../../infrastructure/storage/media-urls.js';
import { StorageService } from '../../infrastructure/storage/storage.service.js';
import { MediaService } from '../media/media.service.js';
import { ChatEvents } from './chat.events.js';
import type { ChatCounts, ChatHead, ChatMessage, ChatSummary, SendMessageDto } from './chat.dto.js';

/** How long a private photo link lasts (SE-08: presigned URLs ≤ 15 min). */
export const PHOTO_URL_TTL_SECONDS = 15 * 60;

interface PhotoJson { id: string; status: string; blurhash: string | null; feedKey: string | null; thumbKey: string | null; width: number | null; height: number | null }
interface PostJson { postId: string; available: boolean; caption: string | null; authorUsername: string | null; thumbKey: string | null }
interface StoryJson { storyId: string; available: boolean; thumbKey: string | null }

@Injectable()
export class ChatService {
  constructor(
    private readonly procedures: ChatProcedures,
    private readonly media: MediaService,
    private readonly mediaJobs: MediaJobs,
    private readonly notifications: NotificationJobs,
    private readonly urls: MediaUrls,
    private readonly storage: StorageService,
    private readonly events: ChatEvents,
  ) {}

  async send(viewerId: string, dto: SendMessageDto): Promise<ChatMessage> {
    if (dto.kind === 'PHOTO') {
      if (!dto.mediaId) throw new ApiError(400, 'VALIDATION_FAILED', 'A photo message needs mediaId.');
      await this.media.assertUploaded(viewerId, dto.mediaId);
    }
    if (dto.kind === 'POST' && !dto.postId) throw new ApiError(400, 'VALIDATION_FAILED', 'A post message needs postId.');
    if (dto.kind === 'STORY_REPLY' && !dto.storyId) throw new ApiError(400, 'VALIDATION_FAILED', 'A story reply needs storyId.');

    const sent = await this.procedures.send(viewerId, {
      recipientId: dto.recipientId, clientId: dto.clientId, kind: dto.kind,
      // A photo keeps its words as its caption; a shared post does not.
      body: dto.kind === 'POST' ? null : dto.body ?? null,
      mediaId: dto.mediaId ?? null, postId: dto.postId ?? null, storyId: dto.storyId ?? null,
    });
    const message = await this.message(viewerId, sent.conversationId, sent.messageId);
    if (sent.replayed) return message;

    // After commit (SP-09).
    for (const mediaId of sent.mediaToProcess) await this.mediaJobs.process(mediaId);
    this.events.toUser(dto.recipientId, 'message.new', message);
    this.events.toUser(viewerId, 'message.new', message); // your other devices
    if (!sent.recipientMuted) await this.notifications.pushMessage(sent.messageId);
    return message;
  }

  async list(viewerId: string, filter: string, cursor?: string, limit?: number): Promise<Page<ChatSummary>> {
    const size = clampLimit(limit);
    const rows = await this.procedures.list(viewerId, filter, decodeCursor(cursor), size);
    return toPage(rows, size, (r) => ({ time: r.last_message_at!, id: r.conversation_id! }), (r) => this.toSummary(r));
  }

  async counts(viewerId: string): Promise<ChatCounts> {
    return this.procedures.counts(viewerId);
  }

  async head(viewerId: string, by: { otherId?: string; conversationId?: string }): Promise<ChatHead> {
    return this.toHead(await this.procedures.head(viewerId, by.otherId ?? null, by.conversationId ?? null));
  }

  async messages(viewerId: string, conversationId: string, cursor?: string, limit?: number): Promise<Page<ChatMessage>> {
    const size = clampLimit(limit);
    const rows = await this.procedures.messages(viewerId, conversationId, decodeCursor(cursor)?.id ?? null, size);
    const kept = rows.slice(0, size);
    const items = await Promise.all(kept.map((r) => this.toMessage(conversationId, r)));
    const page = toPage(rows, size, (r) => ({ time: r.created_at!, id: r.message_id! }), (r) => r.message_id!);
    return { items, nextCursor: page.nextCursor };
  }

  async read(viewerId: string, conversationId: string, upTo?: string) {
    const result = await this.procedures.read(viewerId, conversationId, upTo ?? null);
    // A request shows the sender no read state (BR-CH-04).
    if (result.changed && result.myState === 'ACTIVE') {
      this.events.toUser(result.otherId, 'message.read', { conversationId, readUpTo: result.readUpTo });
    }
    return { readUpTo: result.readUpTo };
  }

  /** The viewer's phone has everything so far: tell the senders (BR-CH-03). */
  async delivered(viewerId: string): Promise<void> {
    for (const row of await this.procedures.delivered(viewerId)) {
      this.events.toUser(row.otherId, 'message.delivered', { conversationId: row.conversationId, deliveredUpTo: row.deliveredUpTo });
    }
  }

  async answer(viewerId: string, conversationId: string, accept: boolean) {
    const result = await this.procedures.answer(viewerId, conversationId, accept);
    if (accept && result.changed) this.events.toUser(result.otherId, 'request.accepted', { conversationId });
    return { state: result.state };
  }

  async deleteMessage(viewerId: string, messageId: string): Promise<void> {
    const result = await this.procedures.deleteMessage(viewerId, messageId);
    if (!result.changed) return;
    const payload = { conversationId: result.conversationId, messageId };
    this.events.toUser(result.otherId, 'message.deleted', payload);
    this.events.toUser(viewerId, 'message.deleted', payload);
  }

  async setMuted(viewerId: string, conversationId: string, muted: boolean) {
    return this.procedures.update(viewerId, conversationId, muted, null);
  }

  async clear(viewerId: string, conversationId: string): Promise<void> {
    await this.procedures.update(viewerId, conversationId, null, true);
  }

  /** Who should see "typing…": the other person, while the viewer may write to them. */
  async typingTarget(viewerId: string, conversationId: string): Promise<string | null> {
    const head = await this.procedures.head(viewerId, null, conversationId);
    return head.can_send && head.my_state === 'ACTIVE' ? head.other_id! : null;
  }

  /** One message as both people see it (photo links signed for this read). */
  private async message(viewerId: string, conversationId: string, messageId: string): Promise<ChatMessage> {
    const rows = await this.procedures.messages(viewerId, conversationId, null, 10);
    const row = rows.find((r) => r.message_id === messageId);
    if (!row) throw new ApiError(404, 'MESSAGE_NOT_FOUND');
    return this.toMessage(conversationId, row);
  }

  private async toMessage(conversationId: string, r: MessageRow): Promise<ChatMessage> {
    const photo = r.media as unknown as PhotoJson | null;
    const post = r.ref_post as unknown as PostJson | null;
    const story = r.ref_story as unknown as StoryJson | null;
    return {
      id: r.message_id!, conversationId, senderId: r.sender_id!, clientId: r.client_id!, kind: r.kind!,
      body: r.body, deleted: r.deleted ?? false,
      photo: photo ? {
        id: photo.id, status: photo.status, blurhash: photo.blurhash, width: photo.width, height: photo.height,
        url: photo.feedKey ? await this.storage.presignGet(photo.feedKey, PHOTO_URL_TTL_SECONDS) : null,
        thumbUrl: photo.thumbKey ? await this.storage.presignGet(photo.thumbKey, PHOTO_URL_TTL_SECONDS) : null,
      } : null,
      post: post ? {
        postId: post.postId, available: post.available, caption: post.available ? post.caption : null,
        authorUsername: post.authorUsername, thumbUrl: post.available ? this.urls.of(post.thumbKey) : null,
      } : null,
      story: story ? { storyId: story.storyId, available: story.available, thumbUrl: story.available ? this.urls.of(story.thumbKey) : null } : null,
      createdAt: r.created_at!.toISOString(),
    };
  }

  private toSummary(r: ConversationRow): ChatSummary {
    return {
      id: r.conversation_id!,
      other: { id: r.other_id!, username: r.other_username!, displayName: r.other_display_name, avatarUrl: this.urls.of(r.other_avatar_key) },
      state: r.my_state!, unreadCount: r.unread_count ?? 0, muted: r.muted ?? false,
      lastMessage: r.last_message_id ? {
        id: r.last_message_id, senderId: r.last_sender_id!, kind: r.last_kind!, body: r.last_body, deleted: r.last_deleted ?? false,
      } : null,
      lastMessageAt: r.last_message_at?.toISOString() ?? null,
      theirReadUpTo: r.their_read_up_to, theirDeliveredUpTo: r.their_delivered_up_to,
    };
  }

  private toHead(r: ChatHeadRow): ChatHead {
    return {
      conversationId: r.conversation_id,
      other: { id: r.other_id!, username: r.other_username!, displayName: r.other_display_name, avatarUrl: this.urls.of(r.other_avatar_key) },
      myState: r.my_state!, theirState: r.their_state!, muted: r.muted ?? false, unreadCount: r.unread_count ?? 0,
      theirReadUpTo: r.their_read_up_to, theirDeliveredUpTo: r.their_delivered_up_to,
      canSend: r.can_send ?? false, blocked: r.blocked ?? false,
    };
  }
}
