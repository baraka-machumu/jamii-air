import { Injectable } from '@nestjs/common';
import { createStory } from '../../generated/prisma/sql/createStory.js';
import { deleteStory } from '../../generated/prisma/sql/deleteStory.js';
import { getStoryTray } from '../../generated/prisma/sql/getStoryTray.js';
import { getStoryViewers } from '../../generated/prisma/sql/getStoryViewers.js';
import { getUserStories } from '../../generated/prisma/sql/getUserStories.js';
import { setStoryLike } from '../../generated/prisma/sql/setStoryLike.js';
import { viewStory } from '../../generated/prisma/sql/viewStory.js';
import type { Cursor } from '../../common/pagination/cursor.js';
import { ProcedureRunner } from './procedure-runner.js';

export type TrayRow = getStoryTray.Result;
export type StoryRow = getUserStories.Result;
export type StoryViewerRow = getStoryViewers.Result;

/** Stories (Schema §24, Kidili K3). */
@Injectable()
export class StoriesProcedures {
  constructor(private readonly db: ProcedureRunner) {}

  async createStory(viewerId: string, mediaId: string, text: string | null, idempotencyKey: string | null, requestHash: string | null) {
    const row = await this.db.one('fn_create_story', createStory(viewerId, mediaId, text, idempotencyKey, requestHash));
    return { storyId: row.story_id!, status: row.status!, mediaToProcess: row.media_to_process ?? [], replayed: row.replayed ?? false };
  }

  getTray(viewerId: string): Promise<TrayRow[]> {
    return this.db.rows('fn_get_story_tray', getStoryTray(viewerId));
  }

  getUserStories(viewerId: string, authorId: string): Promise<StoryRow[]> {
    return this.db.rows('fn_get_user_stories', getUserStories(viewerId, authorId));
  }

  async view(viewerId: string, storyId: string) {
    const row = await this.db.one('fn_view_story', viewStory(viewerId, storyId));
    return { viewCount: row.view_count ?? 0, counted: row.counted ?? false };
  }

  async setLike(viewerId: string, storyId: string, liked: boolean) {
    const row = await this.db.one('fn_set_story_like', setStoryLike(viewerId, storyId, liked));
    return { liked: row.liked ?? false, likeCount: row.like_count ?? 0 };
  }

  getViewers(viewerId: string, storyId: string, cursor: Cursor | undefined, limit: number): Promise<StoryViewerRow[]> {
    return this.db.rows('fn_get_story_viewers', getStoryViewers(viewerId, storyId, cursor?.time ?? null, cursor?.id ?? null, limit));
  }

  async delete(viewerId: string, storyId: string): Promise<void> {
    await this.db.one('fn_delete_story', deleteStory(viewerId, storyId));
  }
}
