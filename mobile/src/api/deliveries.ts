// Delivery agents and deliveries (design §9; BR-SH-17, 18; App Flow §16.9 steps 5–6; Kidili K6f).
// A seller adds agents by username and removes them; an agent accepts or declines, sees the
// deliveries assigned to them and moves each one: collected, on the way, delivered with the buyer's
// 4-digit code, or couldn't deliver. Location sharing comes with the next native build (tracker P5).
import { type QueryClient, useQuery } from '@tanstack/react-query';
import { api, call } from './client';
import { refreshOrder } from './orders';
import type { components } from './schema';

export type ShopAgent = components['schemas']['ShopAgent'];
export type AgentShop = components['schemas']['AgentShop'];
export type MyDelivery = components['schemas']['MyDelivery'];
export type HandoverResult = components['schemas']['HandoverResult'];

export const MAX_AGENTS = 20;
export const MAX_FAIL_REASON = 300;

export const shopAgentsKey = ['agents', 'shop'] as const;
export const agentShopsKey = ['agents', 'mine'] as const;
export const myDeliveriesKey = (all: boolean) => ['deliveries', all] as const;

// ── The seller's agents ──

export function useShopAgents() {
  return useQuery({
    queryKey: shopAgentsKey,
    queryFn: ({ signal }) => call(api.GET('/api/v1/me/shop/agents', { signal })),
    select: (data) => data.items,
  });
}

export async function inviteAgent(queryClient: QueryClient, username: string): Promise<void> {
  await call(api.POST('/api/v1/me/shop/agents', { body: { username: username.replace(/^@/, '') } }));
  await queryClient.invalidateQueries({ queryKey: shopAgentsKey });
}

/** Their open deliveries come back to the shop; says how many. */
export async function removeAgent(queryClient: QueryClient, userId: string): Promise<number> {
  const { returned } = await call(api.DELETE('/api/v1/me/shop/agents/{userId}', { params: { path: { userId } } }));
  await queryClient.invalidateQueries({ queryKey: shopAgentsKey });
  if (returned > 0) void queryClient.invalidateQueries({ queryKey: ['orders'] });
  return returned;
}

// ── Delivering for shops ──

/** The shops you deliver for, and invitations waiting for an answer. */
export function useAgentShops(enabled = true) {
  return useQuery({
    queryKey: agentShopsKey,
    queryFn: ({ signal }) => call(api.GET('/api/v1/me/agent-invites', { signal })),
    select: (data) => data.items,
    enabled,
  });
}

export async function answerInvite(queryClient: QueryClient, sellerId: string, accept: boolean): Promise<void> {
  const route = accept ? '/api/v1/me/agent-invites/{sellerId}/accept' : '/api/v1/me/agent-invites/{sellerId}/decline';
  await call(api.POST(route, { params: { path: { sellerId } } }));
  await queryClient.invalidateQueries({ queryKey: agentShopsKey });
  if (accept) void queryClient.invalidateQueries({ queryKey: ['deliveries'] });
}

export function useMyDeliveries(all: boolean) {
  return useQuery({
    queryKey: myDeliveriesKey(all),
    queryFn: ({ signal }) => call(api.GET('/api/v1/me/deliveries', { params: { query: { all } }, signal })),
    select: (data) => data.items,
  });
}

function refreshDelivery(queryClient: QueryClient, orderId: string): void {
  refreshOrder(queryClient, orderId);
  void queryClient.invalidateQueries({ queryKey: ['deliveries'] });
}

const orderPath = (orderId: string) => ({ params: { path: { orderId } } });

export async function deliveryCollected(queryClient: QueryClient, orderId: string): Promise<void> {
  await call(api.POST('/api/v1/deliveries/{orderId}/collected', orderPath(orderId)));
  refreshDelivery(queryClient, orderId);
}

export async function deliveryStart(queryClient: QueryClient, orderId: string): Promise<void> {
  await call(api.POST('/api/v1/deliveries/{orderId}/start', orderPath(orderId)));
  refreshDelivery(queryClient, orderId);
}

/** The buyer's code: delivered, a wrong code (tries left), or locked after five. Also the seller at pick-up. */
export async function deliveryHandover(queryClient: QueryClient, orderId: string, code: string): Promise<HandoverResult> {
  const result = await call(api.POST('/api/v1/deliveries/{orderId}/handover', { ...orderPath(orderId), body: { code } }));
  refreshDelivery(queryClient, orderId);
  return result;
}

export async function deliveryFailed(queryClient: QueryClient, orderId: string, reason: string): Promise<void> {
  await call(api.POST('/api/v1/deliveries/{orderId}/failed', { ...orderPath(orderId), body: { reason } }));
  refreshDelivery(queryClient, orderId);
}
