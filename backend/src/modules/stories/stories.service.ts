// Stories (Kidili K3.3, BR-ST-01…08). Rules live in the procedures (Schema §24); this layer checks
// the upload exists (MD-02), shapes responses (camelCase, media URLs) and enqueues the media after
// the create call commits (SP-09). The worker publishes the story; the maintenance job ends it.
import { Injectable } from '@nestjs/common';
import { idempotency } from '../../common/idempotency/idempotency-key.js';
import { clampLimit, decodeCursor, type Page, toPage } from '../../common/pagination/cursor.js';
import { type StoryRow, StoriesProcedures, type TrayRow } from '../../infrastructure/db-procedures/stories.procedures.js';
import { MediaJobs } from '../../infrastructure/queue/queue.module.js';
import { MediaUrls } from '../../infrastructure/storage/media-urls.js';
import { LikeState, ViewState } from '../engagement/engagement.dto.js';
import { MediaService } from '../media/media.service.js';
import type { CreatedStory, CreateStoryDto, Story, StoryList, StoryTray, StoryTrayItem, StoryViewer } from './stories.dto.js';

/** The `media` jsonb fn_get_user_stories builds (one item). */
interface StoryMediaJson {
  id: string;
  kind: string;
  blurhash: string | null;
  feedKey: string | null;
  videoKey: string | null;
  posterKey: string | null;
  durationMs: number | null;
  width: number | null;
  height: number | null;
}

@Injectable()
export class StoriesService {
  constructor(
    private readonly procedures: StoriesProcedures,
    private readonly urls: MediaUrls,
    private readonly media: MediaService,
    private readonly mediaJobs: MediaJobs,
  ) {}

  async create(viewerId: string, dto: CreateStoryDto, idempotencyKey: string | undefined): Promise<CreatedStory> {
    const text = dto.text ?? null;
    const { key, requestHash } = idempotency(idempotencyKey, { mediaId: dto.mediaId, text });
    await this.media.assertUploaded(viewerId, dto.mediaId);

    const created = await this.procedures.createStory(viewerId, dto.mediaId, text, key, requestHash);
    // After commit (SP-09). A replay enqueues nothing; a lost job is requeued by maintenance.
    for (const mediaId of created.mediaToProcess) await this.mediaJobs.process(mediaId);
    return { id: created.storyId, status: created.status };
  }

  async tray(viewerId: string): Promise<StoryTray> {
    return { items: (await this.procedures.getTray(viewerId)).map((r) => this.toTrayItem(r)) };
  }

  async ofUser(viewerId: string, authorId: string): Promise<StoryList> {
    return { items: (await this.procedures.getUserStories(viewerId, authorId)).map((r) => this.toStory(viewerId, r)) };
  }

  view(viewerId: string, storyId: string): Promise<ViewState> {
    return this.procedures.view(viewerId, storyId);
  }

  setLike(viewerId: string, storyId: string, liked: boolean): Promise<LikeState> {
    return this.procedures.setLike(viewerId, storyId, liked);
  }

  async viewers(viewerId: string, storyId: string, cursor?: string, limit?: number): Promise<Page<StoryViewer>> {
    const size = clampLimit(limit);
    const rows = await this.procedures.getViewers(viewerId, storyId, decodeCursor(cursor), size);
    return toPage(rows, size, (r) => ({ time: r.viewed_at!, id: r.user_id! }), (r) => ({
      user: { id: r.user_id!, username: r.username!, displayName: r.display_name, avatarUrl: this.urls.of(r.avatar_key) },
      viewedAt: r.viewed_at!.toISOString(),
      liked: r.liked ?? false,
    }));
  }

  delete(viewerId: string, storyId: string): Promise<void> {
    return this.procedures.delete(viewerId, storyId);
  }

  private toTrayItem(r: TrayRow): StoryTrayItem {
    return {
      author: { id: r.author_id!, username: r.author_username!, displayName: r.author_display_name, avatarUrl: this.urls.of(r.author_avatar_key) },
      isMe: r.is_me ?? false,
      storyCount: r.story_count ?? 0,
      unseenCount: r.unseen_count ?? 0,
      latestAt: r.latest_at?.toISOString() ?? null,
      processing: r.processing ?? false,
    };
  }

  private toStory(viewerId: string, r: StoryRow): Story {
    const m = r.media as unknown as StoryMediaJson;
    return {
      id: r.story_id!,
      text: r.text,
      author: { id: r.author_id!, username: r.author_username!, displayName: r.author_display_name, avatarUrl: this.urls.of(r.author_avatar_key) },
      media: {
        id: m.id, kind: m.kind, blurhash: m.blurhash,
        url: this.urls.of(m.kind === 'VIDEO' ? m.videoKey : m.feedKey),
        posterUrl: this.urls.of(m.posterKey),
        durationMs: m.durationMs, width: m.width, height: m.height,
      },
      viewedByMe: r.viewed_by_me ?? false,
      likedByMe: r.liked_by_me ?? false,
      viewCount: r.view_count,
      likeCount: r.like_count,
      isMine: r.author_id === viewerId,
      createdAt: r.published_at!.toISOString(),
      expiresAt: r.expires_at!.toISOString(),
    };
  }
}
