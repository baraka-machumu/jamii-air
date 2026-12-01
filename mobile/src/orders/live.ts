// Live orders (design §7; TRD §19.2): the order, payment and delivery events arrive on the chat's
// Socket.IO connection (src/chat/socket.ts), in the same `user:<id>` room. Payloads carry ids and
// states only; the screens read the order again when it changed.
//
// Never missing an event (design §7.3): the app keeps the last `seq` it has for each order it has
// read. An event at or below it is old news. When the connection comes back, every order still on
// screen asks GET /orders/:id/events?after=<seq> and is read again if anything happened meanwhile.
// The pay screen also asks for its attempt every 5 s (src/api/orders.ts, usePayment).
import type { QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import type { Socket } from 'socket.io-client';
import { create } from 'zustand';
import { agentShopsKey } from '@/api/deliveries';
import {
  cartKey, type DeliveryLocation, locationKey, OPEN_ATTEMPT, orderEventsAfter, orderKey, type Payment, paymentKey, paymentListKey, refreshOrder,
  useOrder,
} from '@/api/orders';

export interface OrderUpdated { orderId: string; number: number | null; status: string | null; flags: string[]; seq: number | null; at: string }
export interface PaymentUpdated { attemptId: string; orderId: string; status: Payment['status']; message: string | null; seq: number | null; at: string }
export interface DeliveryUpdated { orderId: string; status: string; agentId: string | null; seq: number | null; at: string }
export interface LocationUpdated { orderId: string; lat: number; lng: number; accuracyM: number; at: string }

/** The newest event the app has seen, per order. */
export const useOrderSeq = create<{ seq: Record<string, number> }>(() => ({ seq: {} }));

/** Remembers an order's newest event (from a read order's lastSeq, or an event). */
export function noteSeq(orderId: string, seq: number | null | undefined): void {
  if (seq == null) return;
  const known = useOrderSeq.getState().seq[orderId];
  if (known !== undefined && known >= seq) return;
  useOrderSeq.setState((s) => ({ seq: { ...s.seq, [orderId]: seq } }));
}

/** Whether an event is newer than what the app has (an event without a seq always is). */
function isNew(orderId: string, seq: number | null): boolean {
  if (seq == null) return true;
  const known = useOrderSeq.getState().seq[orderId];
  return known === undefined || seq > known;
}

/** Applies an attempt's new state, never moving a settled attempt back to a waiting one. */
function patchPayment(queryClient: QueryClient, e: PaymentUpdated): void {
  queryClient.setQueryData<Payment>(paymentKey(e.attemptId), (old) => {
    if (!old) return old;
    if (!OPEN_ATTEMPT.has(old.status) && OPEN_ATTEMPT.has(e.status)) return old;
    return { ...old, status: e.status, message: e.message ?? old.message };
  });
  void queryClient.invalidateQueries({ queryKey: paymentKey(e.attemptId) });
}

export function handleOrderEvents(queryClient: QueryClient, s: Socket): void {
  s.on('order.updated', (e: OrderUpdated) => {
    if (!isNew(e.orderId, e.seq)) return;
    noteSeq(e.orderId, e.seq);
    refreshOrder(queryClient, e.orderId);
    // Paid: those lines leave the cart (design §6.4 step 6). Cancelled: the stock is back.
    void queryClient.invalidateQueries({ queryKey: cartKey });
  });
  s.on('payment.updated', (e: PaymentUpdated) => {
    patchPayment(queryClient, e);
    void queryClient.invalidateQueries({ queryKey: paymentListKey });
    if (!isNew(e.orderId, e.seq)) return;
    noteSeq(e.orderId, e.seq);
    refreshOrder(queryClient, e.orderId);
  });
  s.on('delivery.updated', (e: DeliveryUpdated) => {
    void queryClient.invalidateQueries({ queryKey: ['deliveries'] });
    if (!isNew(e.orderId, e.seq)) return;
    noteSeq(e.orderId, e.seq);
    refreshOrder(queryClient, e.orderId);
  });
  s.on('delivery.location', (e: LocationUpdated) => {
    queryClient.setQueryData<DeliveryLocation>(locationKey(e.orderId), (old) => (old
      ? { ...old, lat: e.lat, lng: e.lng, accuracyM: e.accuracyM, at: e.at }
      : old));
  });
  s.on('agent.invite', () => {
    void queryClient.invalidateQueries({ queryKey: agentShopsKey });
  });
}

/** After a reconnect: every order on screen catches up on what it missed. */
export async function catchUp(queryClient: QueryClient): Promise<void> {
  const watched = Object.entries(useOrderSeq.getState().seq).filter(([orderId]) =>
    (queryClient.getQueryCache().find({ queryKey: orderKey(orderId), exact: true })?.getObserversCount() ?? 0) > 0);
  await Promise.all(watched.map(async ([orderId, seq]) => {
    try {
      const { items } = await orderEventsAfter(orderId, seq);
      if (items.length === 0) return;
      noteSeq(orderId, Math.max(...items.map((i) => i.seq)));
      refreshOrder(queryClient, orderId);
      for (const item of items) {
        const attemptId = item.kind === 'PAYMENT' ? item.data?.attemptId : undefined;
        if (typeof attemptId === 'string') void queryClient.invalidateQueries({ queryKey: paymentKey(attemptId) });
      }
      void queryClient.invalidateQueries({ queryKey: cartKey });
    } catch {
      // Offline again: the next reconnect tries again, and the screens poll meanwhile.
    }
  }));
}

/** An order on screen, followed live: its newest event is remembered for catching up. */
export function useLiveOrder(id: string, options?: Parameters<typeof useOrder>[1]) {
  const order = useOrder(id, options);
  const lastSeq = order.data?.lastSeq;
  useEffect(() => { noteSeq(id, lastSeq); }, [id, lastSeq]);
  return order;
}

/** Signing out: another account may sign in next. */
export function resetOrderLive(): void {
  useOrderSeq.setState({ seq: {} });
}
