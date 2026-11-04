// /api/v1/rooms and /api/v1/room-posts (TRD §5.1, Kidili K4.3): Udaku rooms. User token required.
// Static paths (mine, discover, counts) are declared before /rooms/:id.
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { type AuthUser, CurrentUser } from '../../common/auth/auth.decorators.js';
import { IdempotencyKey } from '../../common/http/request-headers.js';
import { PageQuery } from '../users/users.dto.js';
import {
  CreatedRoomPost, CreateRoomDto, CreateRoomPostDto, DiscoverRoomsQuery, JoinState, MarkRoomReadDto, MyRoomPage,
  Room, RoomCardPage, RoomMemberPage, RoomMembersQuery, RoomMemberState, RoomPoll, RoomPostPage, RoomReactionDto,
  RoomReactionState, RoomReadState, UdakuCounts, UpdateRoomDto, VoteDto,
} from './rooms.dto.js';
import { MuteState } from '../chat/chat.dto.js';
import { RoomsService } from './rooms.service.js';

const HOUR = 3_600_000;

@ApiTags('rooms')
@ApiBearerAuth()
@Controller()
export class RoomsController {
  constructor(private readonly rooms: RoomsService) {}

  @Post('rooms')
  @Throttle({ default: { limit: 10, ttl: HOUR } })
  @ApiOperation({ summary: 'Start an Udaku room (BR-UD-01); you are its host and first member. At most 20 rooms' })
  @ApiResponse({ status: 201, type: Room })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateRoomDto): Promise<Room> {
    return this.rooms.create(user.id, dto);
  }

  @Get('rooms/mine')
  @ApiOperation({ summary: 'Your rooms, latest post first, with unread counts (BR-UD-07)' })
  @ApiResponse({ status: 200, type: MyRoomPage })
  mine(@CurrentUser() user: AuthUser, @Query() page: PageQuery) {
    return this.rooms.mine(user.id, page.cursor, page.limit);
  }

  @Get('rooms/discover')
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @ApiOperation({ summary: 'Rooms to join: listed open rooms you are not in, most members first, by topic or name' })
  @ApiResponse({ status: 200, type: RoomCardPage })
  discover(@CurrentUser() user: AuthUser, @Query() q: DiscoverRoomsQuery) {
    return this.rooms.discover(user.id, q);
  }

  @Get('rooms/counts')
  @ApiOperation({ summary: 'For the Udaku tab’s dot: open, unmuted rooms with unseen posts (BR-UD-06)' })
  @ApiResponse({ status: 200, type: UdakuCounts })
  counts(@CurrentUser() user: AuthUser): Promise<UdakuCounts> {
    return this.rooms.counts(user.id);
  }

  @Get('rooms/:id')
  @ApiOperation({ summary: 'A room’s header and your place in it; listed or not (an unlisted room opens by link)' })
  @ApiResponse({ status: 200, type: Room })
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<Room> {
    return this.rooms.get(user.id, id);
  }

  @Patch('rooms/:id')
  @Throttle({ default: { limit: 30, ttl: HOUR } })
  @ApiOperation({ summary: 'Edit your room (host): only the fields sent change' })
  @ApiResponse({ status: 200, type: Room })
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRoomDto): Promise<Room> {
    return this.rooms.update(user.id, id, dto);
  }

  @Delete('rooms/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete your room (host): gone for everyone, with its posts' })
  @ApiResponse({ status: 204 })
  delete(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.rooms.delete(user.id, id);
  }

  @Put('rooms/:id/join')
  @Throttle({ default: { limit: 120, ttl: HOUR } })
  @ApiOperation({ summary: 'Join a room (idempotent; BR-UD-03)' })
  @ApiResponse({ status: 200, type: JoinState })
  join(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<JoinState> {
    return this.rooms.join(user.id, id, true);
  }

  @Delete('rooms/:id/join')
  @Throttle({ default: { limit: 120, ttl: HOUR } })
  @ApiOperation({ summary: 'Leave a room (idempotent); the host cannot' })
  @ApiResponse({ status: 200, type: JoinState })
  leave(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<JoinState> {
    return this.rooms.join(user.id, id, false);
  }

  @Put('rooms/:id/mute')
  @ApiOperation({ summary: 'Mute a room’s pushes (members; BR-UD-06)' })
  @ApiResponse({ status: 200, type: MuteState })
  mute(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<MuteState> {
    return this.rooms.setMuted(user.id, id, true);
  }

  @Delete('rooms/:id/mute')
  @ApiOperation({ summary: 'Unmute a room' })
  @ApiResponse({ status: 200, type: MuteState })
  unmute(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<MuteState> {
    return this.rooms.setMuted(user.id, id, false);
  }

  @Post('rooms/:id/read')
  @HttpCode(200)
  @ApiOperation({ summary: 'You have seen the room up to a post (default its latest): unread and views follow' })
  @ApiResponse({ status: 200, type: RoomReadState })
  read(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MarkRoomReadDto): Promise<RoomReadState> {
    return this.rooms.markRead(user.id, id, dto.upTo);
  }

  @Get('rooms/:id/posts')
  @Throttle({ default: { limit: 240, ttl: 60_000 } })
  @ApiOperation({ summary: 'A room’s posts, newest first, with reactions, views and polls' })
  @ApiResponse({ status: 200, type: RoomPostPage })
  posts(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query() page: PageQuery) {
    return this.rooms.posts(user.id, id, page.cursor, page.limit);
  }

  @Post('rooms/:id/posts')
  @Throttle({ default: { limit: 60, ttl: HOUR } })
  @ApiOperation({ summary: 'Post in your room (host only, BR-UD-02): text, 1–10 photos, one video or a poll' })
  @ApiHeader({ name: 'Idempotency-Key', required: false, description: 'Retry-safe create: a repeat within 24 h returns the same post' })
  @ApiResponse({ status: 201, type: CreatedRoomPost })
  createPost(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateRoomPostDto,
    @IdempotencyKey() idempotencyKey?: string): Promise<CreatedRoomPost> {
    return this.rooms.createPost(user.id, id, dto, idempotencyKey);
  }

  @Get('rooms/:id/members')
  @ApiOperation({ summary: 'The members of your room, or the people you banned (host only)' })
  @ApiResponse({ status: 200, type: RoomMemberPage })
  members(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query() q: RoomMembersQuery) {
    return this.rooms.members(user.id, id, q.banned ?? false, q.cursor, q.limit);
  }

  @Post('rooms/:id/members/:userId/remove')
  @HttpCode(200)
  @ApiOperation({ summary: 'Remove a member (host); they may rejoin' })
  @ApiResponse({ status: 200, type: RoomMemberState })
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string) {
    return this.rooms.setMember(user.id, id, userId, 'REMOVE');
  }

  @Post('rooms/:id/members/:userId/ban')
  @HttpCode(200)
  @ApiOperation({ summary: 'Remove and ban a member (host; BR-UD-10): the room is gone for them' })
  @ApiResponse({ status: 200, type: RoomMemberState })
  ban(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string) {
    return this.rooms.setMember(user.id, id, userId, 'BAN');
  }

  @Post('rooms/:id/members/:userId/unban')
  @HttpCode(200)
  @ApiOperation({ summary: 'Lift a ban (host): they may join again' })
  @ApiResponse({ status: 200, type: RoomMemberState })
  unban(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string) {
    return this.rooms.setMember(user.id, id, userId, 'UNBAN');
  }

  @Delete('room-posts/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a post in your room (host)' })
  @ApiResponse({ status: 204 })
  deletePost(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.rooms.deletePost(user.id, id);
  }

  @Put('room-posts/:id/reaction')
  @Throttle({ default: { limit: 600, ttl: HOUR } })
  @ApiOperation({ summary: 'React to a room post with one of six reactions, or change it (members; BR-UD-04)' })
  @ApiResponse({ status: 200, type: RoomReactionState })
  react(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RoomReactionDto): Promise<RoomReactionState> {
    return this.rooms.setReaction(user.id, id, dto.reaction);
  }

  @Delete('room-posts/:id/reaction')
  @Throttle({ default: { limit: 600, ttl: HOUR } })
  @ApiOperation({ summary: 'Remove your reaction (idempotent)' })
  @ApiResponse({ status: 200, type: RoomReactionState })
  unreact(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<RoomReactionState> {
    return this.rooms.setReaction(user.id, id, null);
  }

  @Post('room-posts/:id/vote')
  @HttpCode(200)
  @Throttle({ default: { limit: 300, ttl: HOUR } })
  @ApiOperation({ summary: 'Vote in a poll, once (members; BR-UD-05); returns the results' })
  @ApiResponse({ status: 200, type: RoomPoll })
  vote(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: VoteDto): Promise<RoomPoll> {
    return this.rooms.vote(user.id, id, dto.optionId);
  }
}
