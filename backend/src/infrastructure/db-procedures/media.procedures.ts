import { Injectable } from '@nestjs/common';
import { completeMediaProcessing } from '../../generated/prisma/sql/completeMediaProcessing.js';
import { createUploadIntent } from '../../generated/prisma/sql/createUploadIntent.js';
import { failMediaProcessing } from '../../generated/prisma/sql/failMediaProcessing.js';
import { ProcedureRunner } from './procedure-runner.js';

export interface VariantRecord {
  variant: 'THUMB' | 'FEED' | 'AVATAR_S' | 'AVATAR_M' | 'POSTER' | 'VIDEO_720';
  objectKey: string;
  width: number;
  height: number;
  mimeType: string;
  byteSize: number;
}

/** Uploads and media processing (Schema §7.4). */
@Injectable()
export class MediaProcedures {
  constructor(private readonly db: ProcedureRunner) {}

  async createUploadIntent(viewerId: string, kind: 'IMAGE' | 'VIDEO', purpose: 'POST' | 'AVATAR' | 'STORY' | 'MESSAGE' | 'ROOM_POST' | 'SELLER_ID' | 'PRODUCT', mimeType: string, byteSize: number) {
    const row = await this.db.one('fn_create_upload_intent', createUploadIntent(viewerId, kind, purpose, mimeType, byteSize));
    return { mediaId: row.media_id!, originalKey: row.original_key! };
  }

  /** durationMs is video only (BR-CT-08); a CHECK refuses it on an image. */
  async complete(mediaId: string, width: number, height: number, blurhash: string, variants: VariantRecord[],
    durationMs: number | null = null) {
    // Sent as JSON text (cast to jsonb in the call file): the procedure takes a JSON array.
    const row = await this.db.one('fn_complete_media_processing',
      completeMediaProcessing(mediaId, width, height, blurhash, JSON.stringify(variants), durationMs));
    return {
      postId: row.post_id, postPublished: row.post_published ?? false, authorId: row.author_id,
      roomPostId: row.room_post_id, roomPostPublished: row.room_post_published ?? false,
    };
  }

  async fail(mediaId: string, reason: string) {
    const row = await this.db.one('fn_fail_media_processing', failMediaProcessing(mediaId, reason.slice(0, 255)));
    return { postId: row.post_id, authorId: row.author_id };
  }
}
