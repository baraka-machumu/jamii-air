// Udaku rooms (App Flow §16.6; BR-UD-01…11, Kidili K4.4): your rooms and Rooms to join on the Udaku
// tab, the dot's count, one room's header, posts and members, and the calls a room makes. Reactions
// and votes change the cached post at once; a failed call puts it back.
import { type InfiniteData, type QueryClient, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api, call } from './client';
import type { components } from './schema';

export type Room = components['schemas']['Room'];
export type MyRoom = components['schemas']['MyRoom'];
export type RoomCard = components['schemas']['RoomCard'];
export type RoomPost = components['schemas']['RoomPost'];
export type RoomPoll = components['schemas']['RoomPoll'];
export type RoomMember = components['schemas']['RoomMember'];
type RoomPostPage = components['schemas']['RoomPostPage'];

export const ROOM_TOPICS = [
  'NEWS', 'ENTERTAINMENT', 'MUSIC', 'SPORTS', 'BUSINESS', 'FASHION', 'FOOD', 'TECH', 'FAITH', 'EDUCATION', 'COMMUNITY', 'OTHER',
] as const;
export type RoomTopic = (typeof ROOM_TOPICS)[number];
export const ROOM_REACTIONS = ['LOVE', 'FIRE', 'LAUGH', 'WOW', 'SAD', 'CLAP'] as const;
export type RoomReaction = (typeof ROOM_REACTIONS)[number];
export const REACTION_EMOJI: Record<RoomReaction, string> = { LOVE: '❤️', FIRE: '🔥', LAUGH: '😂', WOW: '😮', SAD: '😢', CLAP: '👏' };
export const MAX_ROOM_NAME = 60;
export const MAX_ROOM_ABOUT = 300;
export const MAX_ROOM_POST = 2000;
export const MAX_POLL_QUESTION = 300;
export const MAX_POLL_OPTION = 80;

export const roomsKey = ['rooms'] as const;
export const myRoomsKey = ['rooms', 'mine'] as const;
export const discoverKey = (topic: RoomTopic | null, q: string) => ['rooms', 'discover', topic, q] as const;
export const udakuCountsKey = ['rooms', 'counts'] as const;
export const roomKey = (id: string) => ['rooms', 'room', id] as const;
export const roomPostsKey = (id: string) => ['rooms', 'posts', id] as const;
export const roomMembersKey = (id: string, banned: boolean) => ['rooms', 'members', id, banned] as const;

export function useMyRooms() {
  return useInfiniteQuery({
    queryKey: myRoomsKey,
    queryFn: ({ pageParam, signal }) => call(api.GET('/api/v1/rooms/mine', { params: { query: { cursor: pageParam, limit: 30 } }, signal })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

export function useRoomsToJoin(topic: RoomTopic | null, q: string) {
  return useInfiniteQuery({
    queryKey: discoverKey(topic, q),
    queryFn: ({ pageParam, signal }) => call(api.GET('/api/v1/rooms/discover', {
      params: { query: { topic: topic ?? undefined, q: q || undefined, cursor: pageParam, limit: 20 } }, signal,
    })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

export function useUdakuCounts(enabled = true) {
  return useQuery({
    queryKey: udakuCountsKey,
    queryFn: ({ signal }) => call(api.GET('/api/v1/rooms/counts', { signal })),
    enabled,
  });
}

export function useRoom(id: string) {
  return useQuery({
    queryKey: roomKey(id),
    queryFn: ({ signal }) => call(api.GET('/api/v1/rooms/{id}', { params: { path: { id } }, signal })),
    enabled: !!id,
  });
}

export function useRoomPosts(id: string, enabled = true) {
  return useInfiniteQuery({
    queryKey: roomPostsKey(id),
    queryFn: ({ pageParam, signal }) => call(api.GET('/api/v1/rooms/{id}/posts', {
      params: { path: { id }, query: { cursor: pageParam, limit: 20 } }, signal,
    })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled,
  });
}

export function useRoomMembers(id: string, banned: boolean) {
  return useInfiniteQuery({
    queryKey: roomMembersKey(id, banned),
    queryFn: ({ pageParam, signal }) => call(api.GET('/api/v1/rooms/{id}/members', {
      params: { path: { id }, query: { banned, cursor: pageParam, limit: 30 } }, signal,
    })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

/** The lists and the dot change with joins, posts and reads: refetch them, they are small. */
export function refreshRoomLists(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: myRoomsKey });
  void queryClient.invalidateQueries({ queryKey: ['rooms', 'discover'] });
  void queryClient.invalidateQueries({ queryKey: udakuCountsKey });
}

function patchRoom(queryClient: QueryClient, id: string, patch: Partial<Room>): void {
  queryClient.setQueryData<Room>(roomKey(id), (room) => room && { ...room, ...patch });
}

export function patchRoomPost(queryClient: QueryClient, roomId: string, postId: string, patch: Partial<RoomPost>): void {
  queryClient.setQueryData<InfiniteData<RoomPostPage>>(roomPostsKey(roomId), (data) => data && ({
    ...data, pages: data.pages.map((page) => ({ ...page, items: page.items.map((p) => (p.id === postId ? { ...p, ...patch } : p)) })),
  }));
}

export async function setJoined(queryClient: QueryClient, id: string, joined: boolean): Promise<void> {
  const path = { params: { path: { id } } };
  const state = await call(joined ? api.PUT('/api/v1/rooms/{id}/join', path) : api.DELETE('/api/v1/rooms/{id}/join', path));
  patchRoom(queryClient, id, { isMember: state.joined, memberCount: state.memberCount, ...(joined ? {} : { muted: false, unreadCount: 0 }) });
  refreshRoomLists(queryClient);
}

export async function setRoomMuted(queryClient: QueryClient, id: string, muted: boolean): Promise<void> {
  const path = { params: { path: { id } } };
  await call(muted ? api.PUT('/api/v1/rooms/{id}/mute', path) : api.DELETE('/api/v1/rooms/{id}/mute', path));
  patchRoom(queryClient, id, { muted });
  refreshRoomLists(queryClient);
}

/** Opening a room reads it (BR-UD-06/08); best effort, the next open marks it again. */
export async function markRoomRead(queryClient: QueryClient, id: string): Promise<void> {
  try {
    await call(api.POST('/api/v1/rooms/{id}/read', { params: { path: { id } }, body: {} }));
    patchRoom(queryClient, id, { unreadCount: 0 });
    refreshRoomLists(queryClient);
  } catch {
    // Nothing to tell the person: their unread count simply stays.
  }
}

/** One reaction per member, changeable; tapping your own again removes it (BR-UD-04). */
export async function react(queryClient: QueryClient, roomId: string, post: RoomPost, reaction: RoomReaction | null): Promise<void> {
  const counts = { ...post.reactionCounts } as Record<string, number>;
  if (post.myReaction) counts[post.myReaction] = (counts[post.myReaction] ?? 1) - 1;
  if (reaction) counts[reaction] = (counts[reaction] ?? 0) + 1;
  for (const key of Object.keys(counts)) if (!counts[key]) delete counts[key];
  const total = post.reactionCount + (reaction ? 1 : 0) - (post.myReaction ? 1 : 0);
  patchRoomPost(queryClient, roomId, post.id, { myReaction: reaction, reactionCounts: counts, reactionCount: total });
  try {
    const path = { params: { path: { id: post.id } } };
    const state = await call(reaction
      ? api.PUT('/api/v1/room-posts/{id}/reaction', { ...path, body: { reaction } })
      : api.DELETE('/api/v1/room-posts/{id}/reaction', path));
    patchRoomPost(queryClient, roomId, post.id, state);
  } catch (error) {
    patchRoomPost(queryClient, roomId, post.id, { myReaction: post.myReaction, reactionCounts: post.reactionCounts, reactionCount: post.reactionCount });
    throw error;
  }
}

export async function vote(queryClient: QueryClient, roomId: string, post: RoomPost, optionId: string): Promise<void> {
  const poll = await call(api.POST('/api/v1/room-posts/{id}/vote', { params: { path: { id: post.id } }, body: { optionId } }));
  patchRoomPost(queryClient, roomId, post.id, { poll });
}

export async function deleteRoomPost(queryClient: QueryClient, roomId: string, postId: string): Promise<void> {
  await call(api.DELETE('/api/v1/room-posts/{id}', { params: { path: { id: postId } } }));
  queryClient.setQueryData<InfiniteData<RoomPostPage>>(roomPostsKey(roomId), (data) => data && ({
    ...data, pages: data.pages.map((page) => ({ ...page, items: page.items.filter((p) => p.id !== postId) })),
  }));
  refreshRoomLists(queryClient);
}

export async function deleteRoom(queryClient: QueryClient, id: string): Promise<void> {
  await call(api.DELETE('/api/v1/rooms/{id}', { params: { path: { id } } }));
  queryClient.removeQueries({ queryKey: roomKey(id) });
  refreshRoomLists(queryClient);
}

export async function setMember(queryClient: QueryClient, roomId: string, userId: string, action: 'remove' | 'ban' | 'unban'): Promise<void> {
  const path = { params: { path: { id: roomId, userId } } };
  await call(action === 'remove' ? api.POST('/api/v1/rooms/{id}/members/{userId}/remove', path)
    : action === 'ban' ? api.POST('/api/v1/rooms/{id}/members/{userId}/ban', path)
      : api.POST('/api/v1/rooms/{id}/members/{userId}/unban', path));
  void queryClient.invalidateQueries({ queryKey: ['rooms', 'members', roomId] });
  void queryClient.invalidateQueries({ queryKey: roomKey(roomId) });
}
