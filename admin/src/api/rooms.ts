// Udaku rooms in the portal (App Flow §16.11, BR-UD-09/11; Kidili K4.5): every room, newest first,
// searched by name or host and filtered by state, and one room with its latest posts in any state,
// its open reports and what has been done to it. The actions are in `moderation.ts`.
import { useInfiniteQuery, useQuery, type UseInfiniteQueryResult, type UseQueryResult } from '@tanstack/react-query';
import { api, call } from '@/api/client';
import type { components } from '@/api/schema';

export type RoomItem = components['schemas']['AdminRoomItem'];
export type RoomDetail = components['schemas']['AdminRoomDetail'];
export type RoomPost = components['schemas']['AdminRoomPost'];
type RoomPage = components['schemas']['AdminRoomPage'];

export const ROOM_STATES = ['OPEN', 'CLOSED', 'DELETED'] as const;
export type RoomState = (typeof ROOM_STATES)[number];

export interface RoomFilters {
  q: string;
  state: RoomState | 'ANY';
}

export const DEFAULT_ROOM_FILTERS: RoomFilters = { q: '', state: 'ANY' };

const TOPIC_LABELS: Record<string, string> = {
  NEWS: 'News', ENTERTAINMENT: 'Entertainment', MUSIC: 'Music', SPORTS: 'Sports', BUSINESS: 'Business', FASHION: 'Fashion',
  FOOD: 'Food', TECH: 'Tech', FAITH: 'Faith', EDUCATION: 'Education', COMMUNITY: 'Community', OTHER: 'Other',
};

export const topicLabel = (topic: string): string => TOPIC_LABELS[topic] ?? topic;

export const roomsKey = (filters: RoomFilters) => ['admin', 'rooms', filters.q, filters.state] as const;
export const roomKey = (id: string) => ['admin', 'room', id] as const;

export function useRooms(filters: RoomFilters): UseInfiniteQueryResult<RoomItem[]> {
  return useInfiniteQuery({
    queryKey: roomsKey(filters),
    queryFn: ({ pageParam }) => call(api.GET('/api/v1/admin/rooms', {
      params: {
        query: {
          limit: 25,
          ...(pageParam ? { cursor: pageParam } : {}),
          ...(filters.q ? { q: filters.q } : {}),
          ...(filters.state === 'ANY' ? {} : { state: filters.state }),
        },
      },
    })),
    initialPageParam: '',
    getNextPageParam: (page: RoomPage) => page.nextCursor ?? undefined,
    select: (data) => data.pages.flatMap((page) => page.items),
  });
}

export function useRoom(id: string): UseQueryResult<RoomDetail> {
  return useQuery({
    queryKey: roomKey(id),
    queryFn: () => call(api.GET('/api/v1/admin/rooms/{id}', { params: { path: { id } } })),
  });
}

/** A room's state in one word, for its badge. */
export function roomState(room: { closedAt: string | null; deletedAt: string | null }): RoomState {
  return room.deletedAt ? 'DELETED' : room.closedAt ? 'CLOSED' : 'OPEN';
}
