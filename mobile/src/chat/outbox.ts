// Messages on their way (BR-CH-10; App Flow §16.7 step 3). A message shows at once as "Sending…";
// a photo is uploaded first (purpose MESSAGE, private). It carries a client id from the moment it
// is typed, so Retry — by hand, or when the live connection comes back — sends the same message
// and the server returns the first copy if it already has it: never twice. A refusal that a retry
// cannot fix (a request already waiting, a block) drops it with a message instead.
import type { QueryClient } from '@tanstack/react-query';
import { create } from 'zustand';
import { addMessage, chatHeadKey, type ChatHead, refreshChatLists } from '@/api/chat';
import { api, call } from '@/api/client';
import { ApiError, errorMessage } from '@/api/errors';
import i18n from '@/i18n';
import { prepareImage, uploadImage } from '@/media/upload';
import { showToast } from '@/components/Toast';

export interface PendingMessage {
  clientId: string;
  recipientId: string;
  conversationId: string | null;
  kind: 'TEXT' | 'PHOTO' | 'POST' | 'STORY_REPLY';
  body?: string;
  photo?: { uri: string; width: number; height: number };
  /** Saved once the photo is uploaded, so a retry does not upload it again. */
  mediaId?: string;
  postId?: string;
  storyId?: string;
  state: 'sending' | 'failed';
  createdAt: string;
}

export const useOutbox = create<{ items: PendingMessage[] }>(() => ({ items: [] }));

/** Your own sent photos by message id: they show from the phone while the server makes its copies,
 * so a photo never turns into an empty "on its way" box the moment it is sent. */
export const useSentPhotos = create<{ byId: Record<string, { uri: string; width: number; height: number }> }>(() => ({ byId: {} }));

const update = (clientId: string, patch: Partial<PendingMessage>) =>
  useOutbox.setState((s) => ({ items: s.items.map((m) => (m.clientId === clientId ? { ...m, ...patch } : m)) }));
const drop = (clientId: string) => useOutbox.setState((s) => ({ items: s.items.filter((m) => m.clientId !== clientId) }));

export function newClientId(): string {
  return `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** Errors a retry would only repeat. */
const FINAL = new Set(['MESSAGE_REQUEST_PENDING', 'BLOCKED', 'USER_NOT_FOUND', 'CANNOT_MESSAGE_SELF', 'STORY_NOT_FOUND', 'POST_NOT_FOUND', 'VALIDATION_FAILED']);

export function sendChat(queryClient: QueryClient, draft: Omit<PendingMessage, 'clientId' | 'state' | 'createdAt'>): Promise<boolean> {
  const item: PendingMessage = { ...draft, clientId: newClientId(), state: 'sending', createdAt: new Date().toISOString() };
  useOutbox.setState((s) => ({ items: [...s.items, item] }));
  return runPending(queryClient, item.clientId);
}

/** Sends one queued message; true once the server has it. */
export async function runPending(queryClient: QueryClient, clientId: string): Promise<boolean> {
  const item = useOutbox.getState().items.find((m) => m.clientId === clientId);
  if (!item) return false;
  update(clientId, { state: 'sending' });
  try {
    let mediaId = item.mediaId;
    if (item.kind === 'PHOTO' && !mediaId && item.photo) {
      mediaId = await uploadImage(await prepareImage(item.photo.uri, item.photo.width, item.photo.height), 'MESSAGE');
      update(clientId, { mediaId });
    }
    const message = await call(api.POST('/api/v1/chats/messages', {
      body: {
        recipientId: item.recipientId, clientId, kind: item.kind,
        body: item.body?.trim() || undefined, mediaId, postId: item.postId, storyId: item.storyId,
      },
    }));
    if (item.photo) useSentPhotos.setState((s) => ({ byId: { ...s.byId, [message.id]: item.photo! } }));
    drop(clientId);
    addMessage(queryClient, message);
    // The first message made the chat: the screen that opened it by person now knows its id.
    queryClient.setQueryData<ChatHead>(chatHeadKey(item.recipientId), (head) =>
      head && !head.conversationId ? { ...head, conversationId: message.conversationId } : head);
    if (!item.conversationId) void queryClient.invalidateQueries({ queryKey: chatHeadKey(item.recipientId) });
    refreshChatLists(queryClient);
    return true;
  } catch (error) {
    if (error instanceof ApiError && FINAL.has(error.code)) {
      drop(clientId);
      showToast(errorMessage(error, i18n.t.bind(i18n)));
      void queryClient.invalidateQueries({ queryKey: chatHeadKey(item.recipientId) });
    } else {
      update(clientId, { state: 'failed' });
    }
    return false;
  }
}

/** The connection is back: try every failed message again, oldest first. */
export async function retryFailed(queryClient: QueryClient): Promise<void> {
  for (const item of useOutbox.getState().items.filter((m) => m.state === 'failed')) await runPending(queryClient, item.clientId);
}

export function discardPending(clientId: string): void {
  drop(clientId);
}
