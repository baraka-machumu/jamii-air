// Request / response shapes for chat (TRD §5.1, §19.2; BR-CH-01…10; Kidili K5.3).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { PostAuthor } from '../posts/posts.dto.js';
import { PageQuery } from '../users/users.dto.js';

export const MAX_MESSAGE = 2000;
export const MESSAGE_KINDS = ['TEXT', 'PHOTO', 'POST', 'STORY_REPLY'] as const;
export const CHAT_FILTERS = ['ALL', 'UNREAD', 'REQUESTS'] as const;

const S = { nullable: true, type: String } as const;
const N = { nullable: true, type: Number } as const;

export class SendMessageDto {
  @ApiProperty({ description: 'The person you are writing to; the chat is made on the first message' })
  @IsUUID()
  recipientId!: string;

  @ApiProperty({ description: 'Made by the app, 8–64 of A-Z a-z 0-9 _ . : -. A resend with the same one returns the first message (BR-CH-10)' })
  @Matches(/^[A-Za-z0-9_.:-]{8,64}$/)
  clientId!: string;

  @ApiProperty({ enum: MESSAGE_KINDS })
  @IsIn(MESSAGE_KINDS)
  kind!: (typeof MESSAGE_KINDS)[number];

  @ApiPropertyOptional({ maxLength: MAX_MESSAGE, description: 'TEXT and STORY_REPLY: required; POST and PHOTO: optional words with it are not kept' })
  @IsOptional() @IsString() @MaxLength(MAX_MESSAGE)
  body?: string;

  @ApiPropertyOptional({ description: 'PHOTO: an upload with purpose MESSAGE' })
  @IsOptional() @IsUUID()
  mediaId?: string;

  @ApiPropertyOptional({ description: 'POST: a post you can see (BR-CH-06)' })
  @IsOptional() @IsUUID()
  postId?: string;

  @ApiPropertyOptional({ description: 'STORY_REPLY: the recipient’s live story (BR-ST-07)' })
  @IsOptional() @IsUUID()
  storyId?: string;
}

export class ReadDto {
  @ApiPropertyOptional({ description: 'Read up to this message; the newest when left out' })
  @IsOptional() @IsUUID()
  upTo?: string;
}

export class ChatListQuery extends PageQuery {
  @ApiPropertyOptional({ enum: CHAT_FILTERS, description: 'ALL (default) · UNREAD · REQUESTS (BR-CH-05)' })
  @IsOptional() @IsIn(CHAT_FILTERS)
  filter?: (typeof CHAT_FILTERS)[number];
}

export class MuteDto {
  @ApiProperty() @IsBoolean() muted!: boolean;
}

export class MessagePhoto {
  @ApiProperty() id!: string;
  @ApiProperty({ description: 'READY once processed; until then there is no url' }) status!: string;
  @ApiProperty(S) blurhash!: string | null;
  @ApiProperty({ ...S, description: 'Private: a link for the two of you, valid 15 minutes' }) url!: string | null;
  @ApiProperty(S) thumbUrl!: string | null;
  @ApiProperty(N) width!: number | null;
  @ApiProperty(N) height!: number | null;
}

export class MessagePostRef {
  @ApiProperty() postId!: string;
  @ApiProperty({ description: 'False when you can no longer open it' }) available!: boolean;
  @ApiProperty(S) caption!: string | null;
  @ApiProperty(S) authorUsername!: string | null;
  @ApiProperty(S) thumbUrl!: string | null;
}

export class MessageStoryRef {
  @ApiProperty() storyId!: string;
  @ApiProperty({ description: 'False once the story has ended' }) available!: boolean;
  @ApiProperty(S) thumbUrl!: string | null;
}

export class ChatMessage {
  @ApiProperty() id!: string;
  @ApiProperty() conversationId!: string;
  @ApiProperty() senderId!: string;
  @ApiProperty() clientId!: string;
  @ApiProperty({ enum: MESSAGE_KINDS }) kind!: string;
  @ApiProperty(S) body!: string | null;
  @ApiProperty({ description: 'Deleted for everyone (BR-CH-07): no body, no photo' }) deleted!: boolean;
  @ApiProperty({ type: MessagePhoto, nullable: true }) photo!: MessagePhoto | null;
  @ApiProperty({ type: MessagePostRef, nullable: true }) post!: MessagePostRef | null;
  @ApiProperty({ type: MessageStoryRef, nullable: true }) story!: MessageStoryRef | null;
  @ApiProperty() createdAt!: string;
}

export class MessagePage {
  @ApiProperty({ type: [ChatMessage], description: 'Newest first' }) items!: ChatMessage[];
  @ApiProperty(S) nextCursor!: string | null;
}

export class LastMessage {
  @ApiProperty() id!: string;
  @ApiProperty() senderId!: string;
  @ApiProperty({ enum: MESSAGE_KINDS }) kind!: string;
  @ApiProperty(S) body!: string | null;
  @ApiProperty() deleted!: boolean;
}

export class ChatSummary {
  @ApiProperty() id!: string;
  @ApiProperty({ type: PostAuthor }) other!: PostAuthor;
  @ApiProperty({ enum: ['ACTIVE', 'REQUESTED', 'DECLINED'] }) state!: string;
  @ApiProperty() unreadCount!: number;
  @ApiProperty() muted!: boolean;
  @ApiProperty({ type: LastMessage, nullable: true }) lastMessage!: LastMessage | null;
  @ApiProperty(S) lastMessageAt!: string | null;
  @ApiProperty({ ...S, description: 'How far they have read; null until they accepted the chat (BR-CH-04)' }) theirReadUpTo!: string | null;
  @ApiProperty(S) theirDeliveredUpTo!: string | null;
}

export class ChatPage {
  @ApiProperty({ type: [ChatSummary] }) items!: ChatSummary[];
  @ApiProperty(S) nextCursor!: string | null;
}

export class ChatHead {
  @ApiProperty({ ...S, description: 'Null before the first message' }) conversationId!: string | null;
  @ApiProperty({ type: PostAuthor }) other!: PostAuthor;
  @ApiProperty({ enum: ['ACTIVE', 'REQUESTED', 'DECLINED'], description: 'Your side: REQUESTED = it is in your Requests' }) myState!: string;
  @ApiProperty({ enum: ['ACTIVE', 'REQUESTED', 'DECLINED'], description: 'Their side: REQUESTED = they have not accepted yet' }) theirState!: string;
  @ApiProperty() muted!: boolean;
  @ApiProperty() unreadCount!: number;
  @ApiProperty(S) theirReadUpTo!: string | null;
  @ApiProperty(S) theirDeliveredUpTo!: string | null;
  @ApiProperty({ description: 'False across a block, and after your one message while a request waits' }) canSend!: boolean;
  @ApiProperty() blocked!: boolean;
}

export class ChatCounts {
  @ApiProperty({ description: 'Chats with unread messages (the Chat tab badge)' }) unreadChats!: number;
  @ApiProperty({ description: 'Requests waiting' }) requests!: number;
}

export class ReadState {
  @ApiProperty(S) readUpTo!: string | null;
}

export class RequestState {
  @ApiProperty({ enum: ['ACTIVE', 'DECLINED'] }) state!: string;
}

export class MuteState {
  @ApiProperty() muted!: boolean;
}
