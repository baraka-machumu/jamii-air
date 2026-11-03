// /api/v1/stories and /api/v1/users/:id/stories (TRD §5.1, Kidili K3.3). User token required.
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { type AuthUser, CurrentUser } from '../../common/auth/auth.decorators.js';
import { IdempotencyKey } from '../../common/http/request-headers.js';
import { LikeState, ViewState } from '../engagement/engagement.dto.js';
import { PageQuery } from '../users/users.dto.js';
import { CreatedStory, CreateStoryDto, StoryList, StoryTray, StoryViewerPage } from './stories.dto.js';
import { StoriesService } from './stories.service.js';

const HOUR = 3_600_000;

@ApiTags('stories')
@ApiBearerAuth()
@Controller()
export class StoriesController {
  constructor(private readonly stories: StoriesService) {}

  @Post('stories')
  @Throttle({ default: { limit: 30, ttl: HOUR } })
  @ApiOperation({ summary: 'Post a story from an upload with purpose STORY; PROCESSING until its media is ready, then seen for 24 hours' })
  @ApiHeader({ name: 'Idempotency-Key', required: false, description: 'Retry-safe create: a repeat within 24 h returns the same story' })
  @ApiResponse({ status: 201, type: CreatedStory })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateStoryDto, @IdempotencyKey() idempotencyKey?: string): Promise<CreatedStory> {
    return this.stories.create(user.id, dto, idempotencyKey);
  }

  @Get('stories')
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @ApiOperation({ summary: 'The Stories tab: you first, then people you follow with a story, unseen first (BR-ST-04)' })
  @ApiResponse({ status: 200, type: StoryTray })
  tray(@CurrentUser() user: AuthUser): Promise<StoryTray> {
    return this.stories.tray(user.id);
  }

  @Get('users/:id/stories')
  @Throttle({ default: { limit: 240, ttl: 60_000 } })
  @ApiOperation({ summary: 'One person’s live stories, oldest first; empty when there are none you may see' })
  @ApiResponse({ status: 200, type: StoryList })
  ofUser(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<StoryList> {
    return this.stories.ofUser(user.id, id);
  }

  @Post('stories/:id/view')
  @HttpCode(200)
  // One call per story watched, like an Ocean view.
  @Throttle({ default: { limit: 1200, ttl: HOUR } })
  @ApiOperation({ summary: 'You saw this story: counts once per person, never for the author' })
  @ApiResponse({ status: 200, type: ViewState })
  view(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<ViewState> {
    return this.stories.view(user.id, id);
  }

  @Put('stories/:id/like')
  @Throttle({ default: { limit: 600, ttl: HOUR } })
  @ApiOperation({ summary: 'Like a story (idempotent; only the author sees it)' })
  @ApiResponse({ status: 200, type: LikeState })
  like(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<LikeState> {
    return this.stories.setLike(user.id, id, true);
  }

  @Delete('stories/:id/like')
  @Throttle({ default: { limit: 600, ttl: HOUR } })
  @ApiOperation({ summary: 'Unlike a story (idempotent)' })
  @ApiResponse({ status: 200, type: LikeState })
  unlike(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<LikeState> {
    return this.stories.setLike(user.id, id, false);
  }

  @Get('stories/:id/viewers')
  @ApiOperation({ summary: 'Who has seen your story, latest first (the author only, BR-ST-06)' })
  @ApiResponse({ status: 200, type: StoryViewerPage })
  viewers(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query() page: PageQuery) {
    return this.stories.viewers(user.id, id, page.cursor, page.limit);
  }

  @Delete('stories/:id')
  @HttpCode(204)
  @Throttle({ default: { limit: 60, ttl: HOUR } })
  @ApiOperation({ summary: 'Delete your own story, at once for everyone (idempotent)' })
  @ApiResponse({ status: 204 })
  delete(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.stories.delete(user.id, id);
  }
}
