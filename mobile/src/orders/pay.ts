// What the pay screen of an order is doing (src/app/order/[id]/pay.tsx): the channel and number
// chosen at checkout, to start with, and the attempt it follows. Kept outside the screen so the
// card page's way back (jamiiair://pay/<attemptId>, src/app/pay/[id].tsx) can hand the attempt to it.
import { create } from 'zustand';
import type { ChannelCode } from '@/api/orders';

export interface PayIntent {
  channel?: ChannelCode;
  /** For a push: the number to prompt, as typed. */
  msisdn?: string;
  /** The attempt on screen. */
  attemptId?: string;
  /** Card: the gateway's page for this attempt (only the start answer carries it). */
  redirectUrl?: string | null;
}

export const usePayIntent = create<{ byOrder: Record<string, PayIntent> }>(() => ({ byOrder: {} }));

export function setPayIntent(orderId: string, patch: PayIntent): void {
  usePayIntent.setState((s) => ({ byOrder: { ...s.byOrder, [orderId]: { ...s.byOrder[orderId], ...patch } } }));
}

export function resetPayIntents(): void {
  usePayIntent.setState({ byOrder: {} });
}
