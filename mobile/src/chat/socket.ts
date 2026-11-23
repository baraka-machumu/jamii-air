// The live connection for chat (TRD §19.2; BR-CH-02, 03). One Socket.IO connection while the app
// is signed in and in the foreground, with the access token; it reconnects when the token rotates
// and closes in the background — pushes cover that (NFR-10). Events update the caches the chat
// screens read (src/api/chat.ts): a new message joins its chat and is told back as delivered; read,
// delivered, deleted and accepted move the marks; typing shows for a few seconds. When it
// (re)connects, failed messages are sent again (src/chat/outbox.ts). The same connection carries
// Shops' order, payment and delivery events (src/orders/live.ts, design §7.1), and a reconnect
// catches the orders on screen up on what they missed.
import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { io, type Socket } from 'socket.io-client';
import { create } from 'zustand';
import { addMessage, type ChatMessage, markRead, patchHead, patchMessage, refreshChatLists } from '@/api/chat';
import { apiBaseUrl } from '@/api/client';
import { catchUp, handleOrderEvents } from '@/orders/live';
import { useSession } from '@/stores/session';
import { useOpenChat } from './open';
import { retryFailed } from './outbox';

export const SOCKET_PATH = '/api/v1/socket';
/** "typing…" stays this long after the last event (they come at most every 2 s). */
export const TYPING_SHOWS_MS = 4000;

/** Who is typing in which chat (conversation id → when they last typed). */
export const useTyping = create<{ at: Record<string, number> }>(() => ({ at: {} }));

/** Whether the other person is typing in this chat now; turns itself off after TYPING_SHOWS_MS. */
export function useIsTyping(conversationId: string | null | undefined): boolean {
  const at = useTyping((s) => (conversationId ? s.at[conversationId] : undefined));
  const [stale, setStale] = useState<number | undefined>(undefined);
  useEffect(() => {
    if (at === undefined) return;
    const timer = setTimeout(() => setStale(at), Math.max(0, at + TYPING_SHOWS_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [at]);
  return at !== undefined && stale !== at;
}

let socket: Socket | null = null;

export function emitTyping(conversationId: string): void {
  socket?.emit('typing', { conversationId });
}

function handle(queryClient: QueryClient, s: Socket): void {
  s.on('connect', () => { void retryFailed(queryClient); void catchUp(queryClient); });
  handleOrderEvents(queryClient, s);
  s.on('message.new', (message: ChatMessage) => {
    addMessage(queryClient, message);
    const me = useSession.getState().user?.id;
    if (message.senderId !== me) {
      s.emit('delivered');
      useTyping.setState((t) => { const at = { ...t.at }; delete at[message.conversationId]; return { at }; });
      if (useOpenChat.getState().conversationId === message.conversationId) void markRead(queryClient, message.conversationId);
    }
    refreshChatLists(queryClient);
  });
  s.on('message.read', ({ conversationId, readUpTo }: { conversationId: string; readUpTo: string }) => {
    patchHead(queryClient, conversationId, { theirReadUpTo: readUpTo, theirDeliveredUpTo: readUpTo });
    refreshChatLists(queryClient);
  });
  s.on('message.delivered', ({ conversationId, deliveredUpTo }: { conversationId: string; deliveredUpTo: string }) => {
    patchHead(queryClient, conversationId, { theirDeliveredUpTo: deliveredUpTo });
  });
  s.on('message.deleted', ({ conversationId, messageId }: { conversationId: string; messageId: string }) => {
    patchMessage(queryClient, conversationId, messageId, { deleted: true, body: null, photo: null, post: null, story: null });
    refreshChatLists(queryClient);
  });
  s.on('typing', ({ conversationId }: { conversationId: string }) => {
    useTyping.setState((t) => ({ at: { ...t.at, [conversationId]: Date.now() } }));
  });
  s.on('request.accepted', ({ conversationId }: { conversationId: string }) => {
    patchHead(queryClient, conversationId, { theirState: 'ACTIVE', canSend: true });
    refreshChatLists(queryClient);
  });
}

/** Holds the connection open while signed in and in the foreground (root layout). */
export function useChatConnection(enabled: boolean): void {
  const queryClient = useQueryClient();
  const token = useSession((s) => s.accessToken);

  useEffect(() => {
    if (!enabled || !token) return;
    const open = () => {
      if (socket) return;
      socket = io(apiBaseUrl(), { path: SOCKET_PATH, transports: ['websocket'], auth: { token } });
      handle(queryClient, socket);
    };
    const close = () => { socket?.disconnect(); socket = null; };
    if (AppState.currentState !== 'background') open();
    const sub = AppState.addEventListener('change', (state) => (state === 'active' ? open() : state === 'background' ? close() : undefined));
    return () => { sub.remove(); close(); };
  }, [enabled, token, queryClient]);
}
