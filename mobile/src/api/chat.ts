// Chat (App Flow §16.7; BR-CH-01…10, Kidili K5.4): the Chats list with its filters, the counts for
// the tab's dot, one chat's head and messages, and the calls the conversation makes. The live
// connection (src/chat/socket.ts) and the sending queue (src/chat/outbox.ts) keep these caches
// up to date as events arrive, so the screens only read them.
import { type InfiniteData, type QueryClient, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api, call } from './client';
import type { components } from './schema';

export type ChatSummary = components['schemas']['ChatSummary'];
export type ChatMessage = components['schemas']['ChatMessage'];
export type ChatHead = components['schemas']['ChatHead'];
export type ChatCounts = components['schemas']['ChatCounts'];
export type ChatFilter = 'ALL' | 'UNREAD' | 'REQUESTS';
type MessagePage = components['schemas']['MessagePage'];

export const chatsKey = ['chats'] as const;
export const chatListKey = (filter: ChatFilter) => ['chats', 'list', filter] as const;
export const chatCountsKey = ['chats', 'counts'] as const;
export const chatHeadKey = (otherId: string) => ['chats', 'head', otherId] as const;
export const chatHeadByIdKey = (conversationId: string) => ['chats', 'head-id', conversationId] as const;
export const messagesKey = (conversationId: string) => ['chats', 'messages', conversationId] as const;

export function useChats(filter: ChatFilter) {
  return useInfiniteQuery({
    queryKey: chatListKey(filter),
    queryFn: ({ pageParam, signal }) => call(api.GET('/api/v1/chats', { params: { query: { filter, cursor: pageParam, limit: 30 } }, signal })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

export function useChatCounts(enabled = true) {
  return useQuery({
    queryKey: chatCountsKey,
    queryFn: ({ signal }) => call(api.GET('/api/v1/chats/counts', { signal })),
    enabled,
  });
}

/** Your chat with a person (conversationId null before the first message). */
export function useChatHead(otherId: string) {
  return useQuery({
    queryKey: chatHeadKey(otherId),
    queryFn: ({ signal }) => call(api.GET('/api/v1/chats/with/{userId}', { params: { path: { userId: otherId } }, signal })),
  });
}

/** A chat by its id (a push names the chat, not the person). */
export function useChatHeadById(conversationId: string) {
  return useQuery({
    queryKey: chatHeadByIdKey(conversationId),
    queryFn: ({ signal }) => call(api.GET('/api/v1/chats/{id}', { params: { path: { id: conversationId } }, signal })),
  });
}

export function useMessages(conversationId: string | null | undefined) {
  return useInfiniteQuery({
    queryKey: messagesKey(conversationId ?? ''),
    queryFn: ({ pageParam, signal }) => call(api.GET('/api/v1/chats/{id}/messages', {
      params: { path: { id: conversationId! }, query: { cursor: pageParam, limit: 30 } }, signal,
    })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: !!conversationId,
    // A new photo has no link until the server has made its copies (a few seconds), and no live
    // event says when: look again every few seconds while one is being made.
    refetchInterval: (query) => (query.state.data?.pages.some((page) => page.items.some(photoInTheMaking)) ? PHOTO_POLL_MS : false),
  });
}

export const PHOTO_POLL_MS = 3000;
/** How long a photo may take before the chat stops looking for it. */
const PHOTO_WAIT_MS = 2 * 60 * 1000;

function photoInTheMaking(m: ChatMessage): boolean {
  return m.kind === 'PHOTO' && !m.deleted && !!m.photo && !m.photo.url
    && (m.photo.status === 'UPLOADED' || m.photo.status === 'PROCESSING')
    && Date.now() - new Date(m.createdAt).getTime() < PHOTO_WAIT_MS;
}

/** Puts a message at the top of its chat (newest first), once, replacing an older copy. */
export function addMessage(queryClient: QueryClient, message: ChatMessage): void {
  queryClient.setQueryData<InfiniteData<MessagePage>>(messagesKey(message.conversationId), (data) => {
    if (!data) return data;
    const exists = data.pages.some((page) => page.items.some((m) => m.id === message.id));
    const pages = data.pages.map((page, i) => ({
      ...page,
      items: exists ? page.items.map((m) => (m.id === message.id ? message : m)) : i === 0 ? [message, ...page.items] : page.items,
    }));
    return { ...data, pages };
  });
}

export function patchMessage(queryClient: QueryClient, conversationId: string, id: string, patch: Partial<ChatMessage>): void {
  queryClient.setQueryData<InfiniteData<MessagePage>>(messagesKey(conversationId), (data) => data && ({
    ...data, pages: data.pages.map((page) => ({ ...page, items: page.items.map((m) => (m.id === id ? { ...m, ...patch } : m)) })),
  }));
}

/** The head of every cached view of a chat (by person and by id). */
export function patchHead(queryClient: QueryClient, conversationId: string, patch: Partial<ChatHead>): void {
  queryClient.setQueriesData<ChatHead>({ queryKey: ['chats'] }, (head) => {
    if (!head || typeof head !== 'object' || !('canSend' in head) || head.conversationId !== conversationId) return head;
    return { ...head, ...patch };
  });
}

/** Lists and counts change with almost every event: refetch them, they are small. */
export function refreshChatLists(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: ['chats', 'list'] });
  void queryClient.invalidateQueries({ queryKey: chatCountsKey });
}

export async function markRead(queryClient: QueryClient, conversationId: string): Promise<void> {
  try {
    await call(api.POST('/api/v1/chats/{id}/read', { params: { path: { id: conversationId } }, body: {} }));
    refreshChatLists(queryClient);
  } catch {
    // Best effort: the next open marks it again.
  }
}

export async function answerRequest(queryClient: QueryClient, conversationId: string, accept: boolean): Promise<void> {
  const path = { params: { path: { id: conversationId } } };
  await call(accept ? api.POST('/api/v1/chats/{id}/accept', path) : api.POST('/api/v1/chats/{id}/decline', path));
  patchHead(queryClient, conversationId, { myState: accept ? 'ACTIVE' : 'DECLINED' });
  refreshChatLists(queryClient);
}

export async function deleteMessage(queryClient: QueryClient, message: ChatMessage): Promise<void> {
  await call(api.DELETE('/api/v1/messages/{id}', { params: { path: { id: message.id } } }));
  patchMessage(queryClient, message.conversationId, message.id, { deleted: true, body: null, photo: null, post: null, story: null });
  refreshChatLists(queryClient);
}

export async function setMuted(queryClient: QueryClient, conversationId: string, muted: boolean): Promise<void> {
  await call(api.PUT('/api/v1/chats/{id}/mute', { params: { path: { id: conversationId } }, body: { muted } }));
  patchHead(queryClient, conversationId, { muted });
}

export async function clearChat(queryClient: QueryClient, conversationId: string): Promise<void> {
  await call(api.DELETE('/api/v1/chats/{id}', { params: { path: { id: conversationId } } }));
  queryClient.removeQueries({ queryKey: messagesKey(conversationId) });
  refreshChatLists(queryClient);
}
