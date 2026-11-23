// Notifications (App Flow §9; BR-NT-01…04): the Activity list, the tab badge (unread count) and
// marking everything read when Activity is opened.
import { type QueryClient, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api, call } from './client';
import type { components } from './schema';

export type Notification = components['schemas']['Notification'];

export const notificationsKey = ['notifications'] as const;
export const notificationListKey = [...notificationsKey, 'list'] as const;
export const unreadKey = [...notificationsKey, 'unread'] as const;

export function useNotifications() {
  return useInfiniteQuery({
    queryKey: notificationListKey,
    queryFn: ({ pageParam, signal }) => call(api.GET('/api/v1/notifications', {
      params: { query: { cursor: pageParam, limit: 30 } }, signal,
    })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

/** The tab badge. Read on app foreground, on a push, and after Activity marks everything read. */
export function useUnreadCount(enabled: boolean) {
  return useQuery({
    queryKey: unreadKey,
    queryFn: ({ signal }) => call(api.GET('/api/v1/notifications/unread-count', { signal })),
    enabled,
    select: (data) => data.count,
  });
}

export async function markAllRead(queryClient: QueryClient): Promise<void> {
  await call(api.POST('/api/v1/notifications/read', { body: { all: true } }));
  queryClient.setQueryData(unreadKey, { count: 0 });
}

/** Notifications about a person rather than a post: they never become "no longer available". */
export const PERSON_TYPES: ReadonlySet<string> = new Set(['FOLLOW', 'FOLLOW_REQUEST', 'FOLLOW_ACCEPTED']);

/** Your seller application was decided (BR-SH-03): about you, from Kidili; the actor is you. */
export const SELLER_TYPES: ReadonlySet<string> = new Set(['SELLER_APPROVED', 'SELLER_REJECTED']);

/** About an order or a delivery (design §12): from the shop, the buyer, the agent or Kidili. */
export const ORDER_TYPES: ReadonlySet<string> = new Set([
  'ORDER_PAID', 'PAYMENT_RECEIVED', 'ORDER_READY', 'ORDER_SENT', 'ORDER_DELIVERED', 'ORDER_COMPLETED', 'ORDER_CANCELLED', 'ORDER_PROBLEM',
  'REFUND_OWED', 'AGENT_INVITED', 'DELIVERY_ASSIGNED', 'DELIVERY_FAILED', 'HANDOVER_LOCKED',
]);

/**
 * Where a notification leads: the post (like, comment, reply), the person (follow, an accepted
 * request), the list of follow requests (someone asked to follow, BR-PR-07), Apply to sell (a
 * seller decision, which goes on to My shop once approved), the order (Shops), or Deliveries (a
 * shop asked you to deliver for it).
 */
export function notificationPath(n: { type: string; postId?: string | null; username?: string | null; orderId?: string | null }): string | null {
  if (n.type === 'AGENT_INVITED') return '/deliveries';
  if (ORDER_TYPES.has(n.type)) return n.orderId ? `/order/${encodeURIComponent(n.orderId)}` : null;
  if (n.type === 'FOLLOW_REQUEST') return '/follow-requests';
  if (SELLER_TYPES.has(n.type)) return '/sell';
  if (PERSON_TYPES.has(n.type)) return n.username ? `/u/${encodeURIComponent(n.username)}` : null;
  return n.postId ? `/p/${encodeURIComponent(n.postId)}` : null;
}
