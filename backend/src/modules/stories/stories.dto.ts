// Request / response shapes for stories (TRD §5.1, BR-ST-01…08, Kidili K3.3).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PostAuthor } from '../posts/posts.dto.js';

export const MAX_STORY_TEXT = 200;

const S = { nullable: true, type: String } as const;
const N = { nullable: true, type: Number } as const;

export class CreateStoryDto {
  @ApiProperty({ description: 'An upload with purpose STORY: one photo, or one video of at most 60 s (BR-ST-01)' })
  @IsUUID()
  mediaId!: string;

  @ApiPropertyOptional({ maxLength: MAX_STORY_TEXT, description: 'A line of text shown on the story' })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_STORY_TEXT)
  text?: string;
}

export class CreatedStory {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['PROCESSING', 'PUBLISHED', 'FAILED', 'HIDDEN', 'DELETED'], description: 'PROCESSING until its media is ready; it then shows for 24 hours. A replay returns where it is now' })
  status!: string;
}

/** One person in the Stories tab (BR-ST-04). */
export class StoryTrayItem {
  @ApiProperty({ type: PostAuthor }) author!: PostAuthor;
  @ApiProperty({ description: 'Your own row, always first' }) isMe!: boolean;
  @ApiProperty() storyCount!: number;
  @ApiProperty({ description: 'Stories you have not seen yet; 0 on your own row' }) unseenCount!: number;
  @ApiProperty(S) latestAt!: string | null;
  @ApiProperty({ description: 'Your own row only: a story of yours is still being processed' }) processing!: boolean;
}

export class StoryTray {
  @ApiProperty({ type: [StoryTrayItem] }) items!: StoryTrayItem[];
}

export class StoryMedia {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['IMAGE', 'VIDEO'] }) kind!: string;
  @ApiProperty(S) blurhash!: string | null;
  @ApiProperty({ ...S, description: 'IMAGE: the full-screen image; VIDEO: the 720p MP4' }) url!: string | null;
  @ApiProperty({ ...S, description: 'VIDEO: the still shown until it plays' }) posterUrl!: string | null;
  @ApiProperty(N) durationMs!: number | null;
  @ApiProperty(N) width!: number | null;
  @ApiProperty(N) height!: number | null;
}

export class Story {
  @ApiProperty() id!: string;
  @ApiProperty(S) text!: string | null;
  @ApiProperty({ type: PostAuthor }) author!: PostAuthor;
  @ApiProperty({ type: StoryMedia }) media!: StoryMedia;
  @ApiProperty() viewedByMe!: boolean;
  @ApiProperty() likedByMe!: boolean;
  @ApiProperty({ ...N, description: 'Your own stories only (BR-ST-06)' }) viewCount!: number | null;
  @ApiProperty({ ...N, description: 'Your own stories only' }) likeCount!: number | null;
  @ApiProperty() isMine!: boolean;
  @ApiProperty() createdAt!: string;
  @ApiProperty() expiresAt!: string;
}

export class StoryList {
  @ApiProperty({ type: [Story], description: 'Oldest first; empty when there are none you may see' }) items!: Story[];
}

export class StoryViewer {
  @ApiProperty({ type: PostAuthor }) user!: PostAuthor;
  @ApiProperty() viewedAt!: string;
  @ApiProperty() liked!: boolean;
}

export class StoryViewerPage {
  @ApiProperty({ type: [StoryViewer] }) items!: StoryViewer[];
  @ApiProperty(S) nextCursor!: string | null;
}
