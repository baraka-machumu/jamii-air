// /api/v1/chats and /api/v1/messages/:id (TRD §5.1, Kidili K5.3). User token required. The live
// events go out over the gateway (chat.gateway.ts); these routes are the source of truth.
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { type AuthUser, CurrentUser } from '../../common/auth/auth.decorators.js';
import { PageQuery } from '../users/users.dto.js';
import {
  ChatCounts, ChatHead, ChatListQuery, ChatMessage, ChatPage, MessagePage, MuteDto, MuteState, ReadDto, ReadState, RequestState, SendMessageDto,
} from './chat.dto.js';
import { ChatService } from './chat.service.js';

const HOUR = 3_600_000;

@ApiTags('chat')
@ApiBearerAuth()
@Controller()
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Post('chats/messages')
  @Throttle({ default: { limit: 600, ttl: HOUR } })
  @ApiOperation({ summary: 'Send a message to a person; the first one starts the chat (or a request, BR-CH-04). A resend with the same clientId returns the first' })
  @ApiResponse({ status: 201, type: ChatMessage })
  send(@CurrentUser() user: AuthUser, @Body() dto: SendMessageDto): Promise<ChatMessage> {
    return this.chat.send(user.id, dto);
  }

  @Get('chats')
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @ApiOperation({ summary: 'Your chats, latest first: ALL, UNREAD or REQUESTS (BR-CH-05)' })
  @ApiResponse({ status: 200, type: ChatPage })
  list(@CurrentUser() user: AuthUser, @Query() q: ChatListQuery) {
    return this.chat.list(user.id, q.filter ?? 'ALL', q.cursor, q.limit);
  }

  @Get('chats/counts')
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @ApiOperation({ summary: 'Chats with unread messages, and requests waiting' })
  @ApiResponse({ status: 200, type: ChatCounts })
  counts(@CurrentUser() user: AuthUser): Promise<ChatCounts> {
    return this.chat.counts(user.id);
  }

  @Get('chats/with/:userId')
  @ApiOperation({ summary: 'Your chat with a person (conversationId null before the first message): Message on a profile' })
  @ApiResponse({ status: 200, type: ChatHead })
  withUser(@CurrentUser() user: AuthUser, @Param('userId', ParseUUIDPipe) userId: string): Promise<ChatHead> {
    return this.chat.head(user.id, { otherId: userId });
  }

  @Get('chats/:id')
  @ApiOperation({ summary: 'A chat’s head: the other person, both sides’ state, can you send' })
  @ApiResponse({ status: 200, type: ChatHead })
  head(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<ChatHead> {
    return this.chat.head(user.id, { conversationId: id });
  }

  @Get('chats/:id/messages')
  @Throttle({ default: { limit: 240, ttl: 60_000 } })
  @ApiOperation({ summary: 'A chat’s messages, newest first; photos as private links valid 15 minutes' })
  @ApiResponse({ status: 200, type: MessagePage })
  messages(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query() page: PageQuery) {
    return this.chat.messages(user.id, id, page.cursor, page.limit);
  }

  @Post('chats/:id/read')
  @HttpCode(200)
  @Throttle({ default: { limit: 1200, ttl: HOUR } })
  @ApiOperation({ summary: 'You read the chat up to a message (the newest when left out); the other person sees it once they accepted' })
  @ApiResponse({ status: 200, type: ReadState })
  read(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReadDto): Promise<ReadState> {
    return this.chat.read(user.id, id, dto.upTo);
  }

  @Post('chats/:id/accept')
  @HttpCode(200)
  @ApiOperation({ summary: 'Accept a message request: it moves to your Chats (BR-CH-04)' })
  @ApiResponse({ status: 200, type: RequestState })
  accept(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<RequestState> {
    return this.chat.answer(user.id, id, true);
  }

  @Post('chats/:id/decline')
  @HttpCode(200)
  @ApiOperation({ summary: 'Delete a message request; the sender is not told and cannot send more' })
  @ApiResponse({ status: 200, type: RequestState })
  decline(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<RequestState> {
    return this.chat.answer(user.id, id, false);
  }

  @Put('chats/:id/mute')
  @ApiOperation({ summary: 'Mute or unmute a chat (no pushes while muted)' })
  @ApiResponse({ status: 200, type: MuteState })
  mute(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MuteDto): Promise<MuteState> {
    return this.chat.setMuted(user.id, id, dto.muted);
  }

  @Delete('chats/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete the chat for you: what is there now is gone for you, the other person keeps theirs' })
  @ApiResponse({ status: 204 })
  clear(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.chat.clear(user.id, id);
  }

  @Delete('messages/:id')
  @HttpCode(204)
  @Throttle({ default: { limit: 120, ttl: HOUR } })
  @ApiOperation({ summary: 'Delete your message for both people (BR-CH-07; idempotent)' })
  @ApiResponse({ status: 204 })
  deleteMessage(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.chat.deleteMessage(user.id, id);
  }
}
