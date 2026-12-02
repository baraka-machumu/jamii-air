// Buying and selling in Shops (design §4–§6, §10; App Flow §16.8, §16.9; Kidili K6 P3): the cart,
// grouped by shop; checkout, one shop at a time (P-1); paying an order by push, card or QR; the
// order for its buyer, seller and delivery agent, with its events; and the order's life after
// payment (ready, sent, received, a problem, a cancellation). The rules and refusals are the
// API's; the app shows them (src/api/errors.ts).
import { type QueryClient, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api, apiBaseUrl, call } from './client';
import type { components } from './schema';

export type Cart = components['schemas']['Cart'];
export type CartShop = components['schemas']['CartShop'];
export type CartLine = components['schemas']['CartLine'];
export type Order = components['schemas']['Order'];
export type OrderCard = components['schemas']['OrderCard'];
export type OrderEvent = components['schemas']['OrderEvent'];
export type Payment = components['schemas']['Payment'];
export type PaymentCard = components['schemas']['PaymentCard'];
export type PaymentChannel = components['schemas']['PaymentChannel'];
export type ChannelCode = PaymentChannel['code'];
export type CheckoutBody = components['schemas']['CheckoutDto'];
export type HandoverCode = components['schemas']['HandoverCode'];
export type DeliveryLocation = components['schemas']['DeliveryLocation'];
export type Sales = components['schemas']['Sales'];
export type SalesDay = components['schemas']['SalesDay'];

export const MAX_QUANTITY = 99;
export const MAX_NOTE = 300;
export const MAX_ADDRESS = 300;
export const MIN_ADDRESS = 5;
export const MAX_LANDMARK = 200;
export const MAX_REASON = 500;
export const MAX_PROBLEM = 1000;
/** The pay screen asks for the attempt this often as well as listening (design §7.3). */
export const PAYMENT_POLL_MS = 5_000;
/** A push still waiting this long can be replaced by a new one (design §5.3). */
export const PUSH_RESEND_AFTER_MS = 15_000;

/** States an attempt is still moving in. */
export const OPEN_ATTEMPT: ReadonlySet<string> = new Set(['CREATED', 'SENT', 'PENDING_CONFIRMATION']);
/** States after which the buyer has paid. */
export const PAID_STATES: ReadonlySet<string> = new Set(['PAID', 'READY_FOR_PICKUP', 'SENT', 'DELIVERED', 'COMPLETED']);

export const ordersKey = ['orders'] as const;
export const cartKey = ['cart'] as const;
export const orderKey = (id: string) => ['orders', 'one', id] as const;
export const orderEventsKey = (id: string) => ['orders', 'events', id] as const;
export const orderListKey = (role: 'buyer' | 'seller', status: string | null, range: DayRange | null = null) =>
  ['orders', 'list', role, status, range?.from ?? null, range?.to ?? null] as const;
export const salesKey = (range: DayRange) => ['orders', 'sales', range.from, range.to] as const;
export const handoverKey = (id: string) => ['orders', 'handover', id] as const;
export const locationKey = (id: string) => ['orders', 'location', id] as const;
export const paymentKey = (id: string) => ['payments', id] as const;
export const channelsKey = ['payments', 'channels'] as const;
export const paymentListKey = ['payments', 'list'] as const;

/** A key for a retry-safe POST (TRD API-08): the same key returns the same result. */
export function newKey(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

// ── Cart (design §4) ──

export function useCart(enabled = true) {
  return useQuery({
    queryKey: cartKey,
    queryFn: ({ signal }) => call(api.GET('/api/v1/cart', { signal })),
    enabled,
  });
}

/** How many of this option are in the cart now (0 when none). */
export function quantityInCart(cart: Cart | undefined, optionId: string): number {
  for (const shop of cart?.shops ?? []) {
    const line = shop.lines.find((l) => l.optionId === optionId);
    if (line) return line.quantity;
  }
  return 0;
}

/** Sets a line's quantity (0 removes it); setting it again also accepts a changed price. */
export async function setCartItem(queryClient: QueryClient, optionId: string, quantity: number): Promise<void> {
  await call(api.PUT('/api/v1/cart/items/{optionId}', { params: { path: { optionId } }, body: { quantity } }));
  await queryClient.invalidateQueries({ queryKey: cartKey });
}

export async function clearCartShop(queryClient: QueryClient, sellerId: string): Promise<void> {
  await call(api.DELETE('/api/v1/cart', { params: { query: { sellerId } } }));
  await queryClient.invalidateQueries({ queryKey: cartKey });
}

// ── Checkout and paying (design §5) ──

/** Places the order for one shop; the same key returns the same order. */
export async function checkout(queryClient: QueryClient, body: CheckoutBody, key: string): Promise<Order> {
  const order = await call(api.POST('/api/v1/checkout', { body, headers: { 'Idempotency-Key': key } }));
  queryClient.setQueryData(orderKey(order.id), order);
  void queryClient.invalidateQueries({ queryKey: ordersKey });
  return order;
}

export function usePaymentChannels() {
  return useQuery({
    queryKey: channelsKey,
    queryFn: ({ signal }) => call(api.GET('/api/v1/payments/channels', { signal })),
    staleTime: 5 * 60_000,
  });
}

export async function startPayment(queryClient: QueryClient, orderId: string, channel: ChannelCode, msisdn: string | undefined, key: string): Promise<Payment> {
  const payment = await call(api.POST('/api/v1/orders/{id}/payments', {
    params: { path: { id: orderId } }, body: { channel, ...(msisdn && { msisdn }) }, headers: { 'Idempotency-Key': key },
  }));
  queryClient.setQueryData(paymentKey(payment.id), payment);
  void queryClient.invalidateQueries({ queryKey: paymentListKey });
  return payment;
}

/** An attempt; asked again every 5 s while it is still moving (the socket usually answers first). */
export function usePayment(id: string | null | undefined) {
  return useQuery({
    queryKey: paymentKey(id ?? ''),
    queryFn: ({ signal }) => call(api.GET('/api/v1/payments/{id}', { params: { path: { id: id! } }, signal })),
    enabled: !!id,
    refetchInterval: (query) => (query.state.data && !OPEN_ATTEMPT.has(query.state.data.status) ? false : PAYMENT_POLL_MS),
  });
}

/** Payment history: my payments, or the money my shop received; `status` is a comma-separated filter. */
export function usePayments(role: 'buyer' | 'seller', { status = null, orderId }: { status?: string | null; orderId?: string } = {}) {
  return useInfiniteQuery({
    queryKey: [...paymentListKey, role, status, orderId ?? null],
    queryFn: ({ pageParam, signal }) => call(api.GET('/api/v1/payments', {
      params: { query: { role, status: status ?? undefined, orderId, cursor: pageParam, limit: 20 } }, signal,
    })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

/** The newest attempt of an order, so the pay screen carries on with it after the app was closed. */
export function useLatestPayment(orderId: string, enabled: boolean) {
  return useQuery({
    queryKey: [...paymentListKey, 'latest', orderId],
    queryFn: ({ signal }) => call(api.GET('/api/v1/payments', { params: { query: { role: 'buyer', orderId, limit: 1 } }, signal })),
    select: (page) => page.items[0] ?? null,
    enabled,
    gcTime: 0,
    retry: 1,
  });
}

/** Asks the gateway about an attempt now (back from the card page). */
export async function checkPayment(queryClient: QueryClient, id: string): Promise<Payment> {
  const payment = await call(api.POST('/api/v1/payments/{id}/check', { params: { path: { id } } }));
  queryClient.setQueryData(paymentKey(id), (old: Payment | undefined) => ({ ...payment, redirectUrl: payment.redirectUrl ?? old?.redirectUrl ?? null }));
  void queryClient.invalidateQueries({ queryKey: orderKey(payment.orderId) });
  return payment;
}

export async function retryBill(queryClient: QueryClient, orderId: string): Promise<Order> {
  return saveOrder(queryClient, await call(api.POST('/api/v1/orders/{id}/bill/retry', { params: { path: { id: orderId } } })));
}

// ── Orders ──

/** Calendar days in Tanzania, YYYY-MM-DD, both included. */
export interface DayRange { from: string; to: string }

/** My orders (buyer), My shop → Orders or Transactions (seller); `status` is a comma-separated filter, `range` the days placed. */
export function useOrders(role: 'buyer' | 'seller', status: string | null = null, range: DayRange | null = null) {
  return useInfiniteQuery({
    queryKey: orderListKey(role, status, range),
    queryFn: ({ pageParam, signal }) => call(api.GET('/api/v1/orders', {
      params: { query: { role, status: status ?? undefined, from: range?.from, to: range?.to, cursor: pageParam, limit: 20 } }, signal,
    })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

/** An order; `pollWhile` asks again every 5 s while it holds (the bill being got ready). */
export function useOrder(id: string, { pollWhile }: { pollWhile?: (order: Order | undefined) => boolean } = {}) {
  return useQuery({
    queryKey: orderKey(id),
    queryFn: ({ signal }) => call(api.GET('/api/v1/orders/{id}', { params: { path: { id } }, signal })),
    enabled: !!id,
    refetchInterval: (query) => (pollWhile?.(query.state.data) ? PAYMENT_POLL_MS : false),
  });
}

/** Everything that happened to the order, oldest first: its timeline. */
export function useOrderEvents(id: string) {
  return useQuery({
    queryKey: orderEventsKey(id),
    queryFn: ({ signal }) => call(api.GET('/api/v1/orders/{id}/events', { params: { path: { id }, query: { after: 0, limit: 200 } }, signal })),
    enabled: !!id,
    select: (data) => data.items,
  });
}

/** What happened after `after` (catching up after a reconnect, design §7.3). */
export function orderEventsAfter(id: string, after: number) {
  return call(api.GET('/api/v1/orders/{id}/events', { params: { path: { id }, query: { after } } }));
}

export function useHandoverCode(id: string, enabled: boolean) {
  return useQuery({
    queryKey: handoverKey(id),
    queryFn: ({ signal }) => call(api.GET('/api/v1/orders/{id}/handover-code', { params: { path: { id } }, signal })),
    enabled: !!id && enabled,
  });
}

/** After any change to an order: it, its timeline, the lists and the shop's sales are read again. */
export function refreshOrder(queryClient: QueryClient, id: string): void {
  void queryClient.invalidateQueries({ queryKey: orderKey(id) });
  void queryClient.invalidateQueries({ queryKey: orderEventsKey(id) });
  void queryClient.invalidateQueries({ queryKey: handoverKey(id) });
  void queryClient.invalidateQueries({ queryKey: ['orders', 'list'] });
  void queryClient.invalidateQueries({ queryKey: ['orders', 'sales'] });
  void queryClient.invalidateQueries({ queryKey: paymentListKey });
}

function saveOrder(queryClient: QueryClient, order: Order): Order {
  queryClient.setQueryData(orderKey(order.id), order);
  refreshOrder(queryClient, order.id);
  return order;
}

const path = (id: string) => ({ params: { path: { id } } });

/** The buyer cancels an order that is not paid yet; its stock comes back at once. */
export async function cancelOrder(queryClient: QueryClient, id: string): Promise<Order> {
  const order = saveOrder(queryClient, await call(api.POST('/api/v1/orders/{id}/cancel', path(id))));
  void queryClient.invalidateQueries({ queryKey: cartKey });
  return order;
}

export async function confirmReceived(queryClient: QueryClient, id: string): Promise<Order> {
  return saveOrder(queryClient, await call(api.POST('/api/v1/orders/{id}/received', path(id))));
}

export async function raiseProblem(queryClient: QueryClient, id: string, details: string): Promise<Order> {
  return saveOrder(queryClient, await call(api.POST('/api/v1/orders/{id}/problem', { ...path(id), body: { details } })));
}

export async function markReady(queryClient: QueryClient, id: string): Promise<Order> {
  return saveOrder(queryClient, await call(api.POST('/api/v1/orders/{id}/ready', path(id))));
}

export async function sellerCancel(queryClient: QueryClient, id: string, reason: string): Promise<Order> {
  return saveOrder(queryClient, await call(api.POST('/api/v1/orders/{id}/seller-cancel', { ...path(id), body: { reason } })));
}

/** One of the shop's agents delivers it, or (`agentId` null) the seller does. */
export async function assignDelivery(queryClient: QueryClient, id: string, agentId: string | null): Promise<Order> {
  const body = agentId ? { agentId } : { self: true };
  return saveOrder(queryClient, await call(api.POST('/api/v1/orders/{id}/assign', { ...path(id), body })));
}

/** The seller delivers without using the app: the buyer's code still closes the order. */
export async function markSent(queryClient: QueryClient, id: string): Promise<Order> {
  return saveOrder(queryClient, await call(api.POST('/api/v1/orders/{id}/mark-sent', path(id))));
}

export async function unlockHandover(queryClient: QueryClient, id: string): Promise<Order> {
  return saveOrder(queryClient, await call(api.POST('/api/v1/orders/{id}/handover/unlock', path(id))));
}

/** "Order #2051". */
export const orderTitle = (number: number) => `#${number}`;

// ── Receipts and the shop's sales (K6 P8) ──

/** A paid order's receipt as a PDF: a link the phone's browser downloads, good for 10 minutes. */
export async function receiptUrl(orderId: string, lang: string): Promise<string> {
  const link = await call(api.POST('/api/v1/orders/{id}/receipt-link', {
    params: { path: { id: orderId } }, body: { lang: lang === 'sw' ? 'sw' : 'en' },
  }));
  return `${apiBaseUrl()}${link.path}`;
}

/** My shop → Sales summary: totals per day and for the range. */
export function useSales(range: DayRange) {
  return useQuery({
    queryKey: salesKey(range),
    queryFn: ({ signal }) => call(api.GET('/api/v1/me/sales', { params: { query: range }, signal })),
  });
}

/** Today in Tanzania (UTC+3 all year), YYYY-MM-DD. */
export function tzToday(now = Date.now()): string {
  return new Date(now + 3 * 3_600_000).toISOString().slice(0, 10);
}

/** The day `days` after (or before) a YYYY-MM-DD day. */
export function addDays(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The longest range the summary takes (the API refuses more). */
export const MAX_SALES_DAYS = 93;
