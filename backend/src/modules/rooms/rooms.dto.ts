// Request / response shapes for Udaku rooms (TRD §5.1, BR-UD-01…11, Kidili K4.3).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength, ValidateIf,
} from 'class-validator';
import { PostMedia } from '../posts/posts.dto.js';
import { PageQuery } from '../users/users.dto.js';

export const ROOM_TOPICS = [
  'NEWS', 'ENTERTAINMENT', 'MUSIC', 'SPORTS', 'BUSINESS', 'FASHION', 'FOOD', 'TECH', 'FAITH', 'EDUCATION', 'COMMUNITY', 'OTHER',
] as const;
export const ROOM_REACTIONS = ['LOVE', 'FIRE', 'LAUGH', 'WOW', 'SAD', 'CLAP'] as const;
export const ROOM_POST_KINDS = ['TEXT', 'PHOTO', 'VIDEO', 'POLL'] as const;

const S = { nullable: true, type: String } as const;
const N = { nullable: true, type: Number } as const;

export class CreateRoomDto {
  @ApiProperty({ minLength: 2, maxLength: 60, description: 'Unique among your rooms' })
  @IsString() @MinLength(2) @MaxLength(60)
  name!: string;

  @ApiPropertyOptional({ maxLength: 300, description: 'What the room is about' })
  @IsOptional() @IsString() @MaxLength(300)
  about?: string;

  @ApiProperty({ enum: ROOM_TOPICS })
  @IsIn(ROOM_TOPICS)
  topic!: string;

  @ApiPropertyOptional({ default: true, description: 'Shown in Rooms to join; otherwise opened by link only (BR-UD-03)' })
  @IsOptional() @IsBoolean()
  isListed?: boolean;

  @ApiPropertyOptional({ description: 'An upload with purpose AVATAR: the room photo' })
  @IsOptional() @IsUUID()
  avatarMediaId?: string;
}

export class UpdateRoomDto {
  @ApiPropertyOptional({ minLength: 2, maxLength: 60 })
  @IsOptional() @IsString() @MinLength(2) @MaxLength(60)
  name?: string;

  @ApiPropertyOptional({ ...S, maxLength: 300, description: 'null or "" clears it' })
  @ValidateIf((_, v) => v !== null) @IsOptional() @IsString() @MaxLength(300)
  about?: string | null;

  @ApiPropertyOptional({ enum: ROOM_TOPICS })
  @IsOptional() @IsIn(ROOM_TOPICS)
  topic?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsBoolean()
  isListed?: boolean;

  @ApiPropertyOptional({ ...S, description: 'An upload with purpose AVATAR; null removes the photo' })
  @ValidateIf((_, v) => v !== null) @IsOptional() @IsUUID()
  avatarMediaId?: string | null;
}

export class RoomHost {
  @ApiProperty() id!: string;
  @ApiProperty() username!: string;
  @ApiProperty(S) displayName!: string | null;
  @ApiProperty(S) avatarUrl!: string | null;
  @ApiProperty({ description: 'Given by an admin only (BR-UD-11)' }) isVerified!: boolean;
}

/** A room's header and your place in it (App Flow §16.6). */
export class Room {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty(S) about!: string | null;
  @ApiProperty({ enum: ROOM_TOPICS }) topic!: string;
  @ApiProperty(S) avatarUrl!: string | null;
  @ApiProperty({ ...S, description: 'The larger photo, for the room header' }) avatarLargeUrl!: string | null;
  @ApiProperty() isListed!: boolean;
  @ApiProperty({ description: 'Given by an admin only (BR-UD-11)' }) isVerified!: boolean;
  @ApiProperty() memberCount!: number;
  @ApiProperty() postCount!: number;
  @ApiProperty({ description: 'Closed by Kidili for breaking the rules (BR-UD-09): no posts, no joining' }) closed!: boolean;
  @ApiProperty({ ...S, description: 'Why it was closed; the host only' }) closedReason!: string | null;
  @ApiProperty({ type: RoomHost }) host!: RoomHost;
  @ApiProperty() isHost!: boolean;
  @ApiProperty() isMember!: boolean;
  @ApiProperty() muted!: boolean;
  @ApiProperty({ description: 'Posts after your read mark, up to 100' }) unreadCount!: number;
  @ApiProperty({ description: 'The link that opens this room, listed or not' }) shareUrl!: string;
  @ApiProperty() createdAt!: string;
}

/** One of your rooms in the Udaku tab (BR-UD-07). */
export class MyRoom {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty(S) avatarUrl!: string | null;
  @ApiProperty() isVerified!: boolean;
  @ApiProperty() memberCount!: number;
  @ApiProperty() isHost!: boolean;
  @ApiProperty() muted!: boolean;
  @ApiProperty() closed!: boolean;
  @ApiProperty({ ...S, enum: ROOM_POST_KINDS }) lastPostKind!: string | null;
  @ApiProperty({ ...S, description: 'The latest post’s text, up to 140 characters' }) lastPostPreview!: string | null;
  @ApiProperty(S) lastPostAt!: string | null;
  @ApiProperty({ description: 'Up to 100; 0 for a closed room' }) unreadCount!: number;
}

export class MyRoomPage {
  @ApiProperty({ type: [MyRoom] }) items!: MyRoom[];
  @ApiProperty(S) nextCursor!: string | null;
}

export class RoomCardHost {
  @ApiProperty() id!: string;
  @ApiProperty() username!: string;
  @ApiProperty(S) displayName!: string | null;
}

/** A room in Rooms to join (BR-UD-07). */
export class RoomCard {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty(S) about!: string | null;
  @ApiProperty({ enum: ROOM_TOPICS }) topic!: string;
  @ApiProperty(S) avatarUrl!: string | null;
  @ApiProperty() isVerified!: boolean;
  @ApiProperty() memberCount!: number;
  @ApiProperty(S) lastPostAt!: string | null;
  @ApiProperty({ type: RoomCardHost }) host!: RoomCardHost;
}

export class RoomCardPage {
  @ApiProperty({ type: [RoomCard] }) items!: RoomCard[];
  @ApiProperty(S) nextCursor!: string | null;
}

export class DiscoverRoomsQuery extends PageQuery {
  @ApiPropertyOptional({ enum: ROOM_TOPICS })
  @IsOptional() @IsIn(ROOM_TOPICS)
  topic?: string;

  @ApiPropertyOptional({ maxLength: 60, description: 'Part of the room name' })
  @IsOptional() @IsString() @MaxLength(60)
  q?: string;
}

export class UdakuCounts {
  @ApiProperty({ description: 'Open, unmuted rooms with posts you have not seen (the dot on the Udaku tab)' }) unreadRooms!: number;
}

export class JoinState {
  @ApiProperty() joined!: boolean;
  @ApiProperty() memberCount!: number;
}

export class MarkRoomReadDto {
  @ApiPropertyOptional({ description: 'The newest post you have seen; omitted = the room’s latest' })
  @IsOptional() @IsUUID()
  upTo?: string;
}

export class RoomReadState {
  @ApiProperty(S) readUpTo!: string | null;
  @ApiProperty() unreadCount!: number;
}

export class CreateRoomPostDto {
  @ApiProperty({ enum: ROOM_POST_KINDS, description: 'TEXT; PHOTO (1–10 photos); VIDEO (one, ≤ 60 s); POLL (body is the question)' })
  @IsIn(ROOM_POST_KINDS)
  kind!: string;

  @ApiPropertyOptional({ maxLength: 2000, description: 'Required for TEXT and POLL (a question of ≤ 300); optional with media' })
  @IsOptional() @IsString() @MaxLength(2000)
  body?: string;

  @ApiPropertyOptional({ type: [String], description: 'Uploads with purpose ROOM_POST, in order' })
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsUUID('all', { each: true })
  mediaIds?: string[];

  @ApiPropertyOptional({ type: [String], description: 'POLL only: 2–4 distinct options of ≤ 80 characters' })
  @IsOptional() @IsArray() @ArrayMaxSize(4) @IsString({ each: true }) @MaxLength(80, { each: true })
  pollOptions?: string[];
}

export class CreatedRoomPost {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['PROCESSING', 'PUBLISHED', 'FAILED', 'HIDDEN', 'DELETED'], description: 'Text and polls are PUBLISHED at once; photos and videos PROCESSING until ready' })
  status!: string;
}

export class RoomPollOption {
  @ApiProperty() id!: string;
  @ApiProperty() label!: string;
  @ApiProperty({ ...N, description: 'Once you have voted, or to the host' }) voteCount!: number | null;
}

export class RoomPoll {
  @ApiProperty({ type: [RoomPollOption] }) options!: RoomPollOption[];
  @ApiProperty({ ...S, description: 'Your vote; votes are final' }) myOptionId!: string | null;
  @ApiProperty({ ...N, description: 'All votes; once you have voted, or to the host' }) voteCount!: number | null;
}

export class RoomReactionCounts {
  @ApiPropertyOptional() LOVE?: number;
  @ApiPropertyOptional() FIRE?: number;
  @ApiPropertyOptional() LAUGH?: number;
  @ApiPropertyOptional() WOW?: number;
  @ApiPropertyOptional() SAD?: number;
  @ApiPropertyOptional() CLAP?: number;
}

export class RoomPost {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ROOM_POST_KINDS }) kind!: string;
  @ApiProperty(S) body!: string | null;
  @ApiProperty({ enum: ['PROCESSING', 'PUBLISHED', 'FAILED', 'HIDDEN'], description: 'Not PUBLISHED: the host’s own view only' }) status!: string;
  @ApiProperty({ type: [PostMedia] }) media!: PostMedia[];
  @ApiProperty({ type: RoomPoll, nullable: true }) poll!: RoomPoll | null;
  @ApiProperty() reactionCount!: number;
  @ApiProperty({ type: RoomReactionCounts, description: 'Only the reactions someone chose' }) reactionCounts!: RoomReactionCounts;
  @ApiProperty({ ...S, enum: ROOM_REACTIONS }) myReaction!: string | null;
  @ApiProperty({ description: 'Members who have seen it (BR-UD-08)' }) viewCount!: number;
  @ApiProperty({ ...S, description: 'HIDDEN: why Kidili hid it; the host only' }) hiddenReason!: string | null;
  @ApiProperty() createdAt!: string;
}

export class RoomPostPage {
  @ApiProperty({ type: [RoomPost], description: 'Newest first' }) items!: RoomPost[];
  @ApiProperty(S) nextCursor!: string | null;
}

export class RoomReactionDto {
  @ApiProperty({ enum: ROOM_REACTIONS })
  @IsIn(ROOM_REACTIONS)
  reaction!: string;
}

export class RoomReactionState {
  @ApiProperty({ ...S, enum: ROOM_REACTIONS }) myReaction!: string | null;
  @ApiProperty() reactionCount!: number;
  @ApiProperty({ type: RoomReactionCounts }) reactionCounts!: RoomReactionCounts;
}

export class VoteDto {
  @ApiProperty() @IsUUID() optionId!: string;
}

export class RoomMembersQuery extends PageQuery {
  @ApiPropertyOptional({ default: false, description: 'The people you banned instead of the members' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  banned?: boolean;
}

export class RoomMember {
  @ApiProperty({ type: RoomHost }) user!: RoomHost;
  @ApiProperty() isHost!: boolean;
  @ApiProperty({ description: 'When they joined, or for the banned list when they were banned' }) since!: string;
}

export class RoomMemberPage {
  @ApiProperty({ type: [RoomMember] }) items!: RoomMember[];
  @ApiProperty(S) nextCursor!: string | null;
}

export class RoomMemberState {
  @ApiProperty() userId!: string;
  @ApiProperty() isMember!: boolean;
  @ApiProperty() banned!: boolean;
}
