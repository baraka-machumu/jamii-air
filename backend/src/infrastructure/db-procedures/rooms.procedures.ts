import { Injectable } from '@nestjs/common';
import type { InputJsonObject } from '@prisma/client/runtime/client';
import { createRoom } from '../../generated/prisma/sql/createRoom.js';
import { createRoomPost } from '../../generated/prisma/sql/createRoomPost.js';
import { deleteRoom } from '../../generated/prisma/sql/deleteRoom.js';
import { deleteRoomPost } from '../../generated/prisma/sql/deleteRoomPost.js';
import { getMyRooms } from '../../generated/prisma/sql/getMyRooms.js';
import { getRoom } from '../../generated/prisma/sql/getRoom.js';
import { getRoomMembers } from '../../generated/prisma/sql/getRoomMembers.js';
import { getRoomPostPush } from '../../generated/prisma/sql/getRoomPostPush.js';
import { getRoomPosts } from '../../generated/prisma/sql/getRoomPosts.js';
import { getRoomsToJoin } from '../../generated/prisma/sql/getRoomsToJoin.js';
import { getUdakuCounts } from '../../generated/prisma/sql/getUdakuCounts.js';
import { joinRoom } from '../../generated/prisma/sql/joinRoom.js';
import { leaveRoom } from '../../generated/prisma/sql/leaveRoom.js';
import { markRoomRead } from '../../generated/prisma/sql/markRoomRead.js';
import { setRoomMember } from '../../generated/prisma/sql/setRoomMember.js';
import { setRoomMuted } from '../../generated/prisma/sql/setRoomMuted.js';
import { setRoomReaction } from '../../generated/prisma/sql/setRoomReaction.js';
import { updateRoom } from '../../generated/prisma/sql/updateRoom.js';
import { voteRoomPoll } from '../../generated/prisma/sql/voteRoomPoll.js';
import type { Cursor } from '../../common/pagination/cursor.js';
import { ProcedureRunner } from './procedure-runner.js';

export type RoomRow = getRoom.Result;
export type MyRoomRow = getMyRooms.Result;
export type RoomCardRow = getRoomsToJoin.Result;
export type RoomPostRow = getRoomPosts.Result;
export type RoomMemberRow = getRoomMembers.Result;
export type RoomPushRow = getRoomPostPush.Result;
export type RoomMemberAction = 'REMOVE' | 'BAN' | 'UNBAN';

export interface NewRoomPost {
  kind: string;
  body: string | null;
  mediaIds: string[];
  pollOptions: string[];
}

/** Udaku rooms (Schema §26, Kidili K4). */
@Injectable()
export class RoomsProcedures {
  constructor(private readonly db: ProcedureRunner) {}

  async create(viewerId: string, name: string, about: string | null, topic: string, isListed: boolean, avatarMediaId: string | null) {
    const row = await this.db.one('fn_create_room', createRoom(viewerId, name, about, topic, isListed, avatarMediaId));
    return { roomId: row.room_id!, avatarToProcess: row.avatar_to_process ?? [] };
  }

  async update(viewerId: string, roomId: string, patch: InputJsonObject) {
    const row = await this.db.one('fn_update_room', updateRoom(viewerId, roomId, patch));
    return { roomId: row.room_id!, avatarToProcess: row.avatar_to_process ?? [] };
  }

  async delete(viewerId: string, roomId: string): Promise<void> {
    await this.db.one('fn_delete_room', deleteRoom(viewerId, roomId));
  }

  get(viewerId: string, roomId: string): Promise<RoomRow> {
    return this.db.one('fn_get_room', getRoom(viewerId, roomId));
  }

  mine(viewerId: string, cursor: Cursor | undefined, limit: number): Promise<MyRoomRow[]> {
    return this.db.rows('fn_get_my_rooms', getMyRooms(viewerId, cursor?.time ?? null, cursor?.id ?? null, limit));
  }

  /** Rooms to join are ordered by members, so the cursor's `count` stands where a time would. */
  toJoin(viewerId: string, topic: string | null, query: string | null, cursor: { count: number; id: string } | undefined, limit: number) {
    return this.db.rows('fn_get_rooms_to_join', getRoomsToJoin(viewerId, topic, query, cursor?.count ?? null, cursor?.id ?? null, limit));
  }

  async counts(viewerId: string) {
    const row = await this.db.one('fn_get_udaku_counts', getUdakuCounts(viewerId));
    return { unreadRooms: row.unread_rooms ?? 0 };
  }

  async join(viewerId: string, roomId: string, joined: boolean) {
    const row = joined
      ? await this.db.one('fn_join_room', joinRoom(viewerId, roomId))
      : await this.db.one('fn_leave_room', leaveRoom(viewerId, roomId));
    return { joined: row.joined ?? joined, memberCount: row.member_count ?? 0 };
  }

  async setMuted(viewerId: string, roomId: string, muted: boolean) {
    const row = await this.db.one('fn_set_room_muted', setRoomMuted(viewerId, roomId, muted));
    return { muted: row.muted ?? muted };
  }

  async markRead(viewerId: string, roomId: string, upTo: string | null) {
    const row = await this.db.one('fn_mark_room_read', markRoomRead(viewerId, roomId, upTo));
    return { readUpTo: row.read_up_to, unreadCount: row.unread_count ?? 0 };
  }

  async createPost(viewerId: string, roomId: string, post: NewRoomPost, idempotencyKey: string | null, requestHash: string | null) {
    const row = await this.db.one('fn_create_room_post', createRoomPost(viewerId, roomId, post.kind, post.body,
      JSON.stringify(post.mediaIds), JSON.stringify(post.pollOptions), idempotencyKey, requestHash));
    return {
      roomPostId: row.room_post_id!, status: row.status!, mediaToProcess: row.media_to_process ?? [],
      published: row.published ?? false, replayed: row.replayed ?? false,
    };
  }

  posts(viewerId: string, roomId: string, cursorId: string | null, limit: number): Promise<RoomPostRow[]> {
    return this.db.rows('fn_get_room_posts', getRoomPosts(viewerId, roomId, cursorId, limit));
  }

  async deletePost(viewerId: string, roomPostId: string): Promise<void> {
    await this.db.one('fn_delete_room_post', deleteRoomPost(viewerId, roomPostId));
  }

  setReaction(viewerId: string, roomPostId: string, reaction: string | null) {
    return this.db.one('fn_set_room_reaction', setRoomReaction(viewerId, roomPostId, reaction));
  }

  async vote(viewerId: string, roomPostId: string, optionId: string) {
    return (await this.db.one('fn_vote_room_poll', voteRoomPoll(viewerId, roomPostId, optionId))).poll;
  }

  members(viewerId: string, roomId: string, banned: boolean, cursor: Cursor | undefined, limit: number): Promise<RoomMemberRow[]> {
    return this.db.rows('fn_get_room_members', getRoomMembers(viewerId, roomId, banned, cursor?.time ?? null, cursor?.id ?? null, limit));
  }

  async setMember(viewerId: string, roomId: string, userId: string, action: RoomMemberAction) {
    const row = await this.db.one('fn_set_room_member', setRoomMember(viewerId, roomId, userId, action));
    return { userId: row.user_id!, isMember: row.is_member ?? false, banned: row.banned ?? false };
  }

  /** Push worker: the devices to tell about a new room post; this call claims them (Schema §26). */
  pushPayload(roomPostId: string): Promise<RoomPushRow[]> {
    return this.db.rows('fn_get_room_post_push', getRoomPostPush(roomPostId));
  }
}
