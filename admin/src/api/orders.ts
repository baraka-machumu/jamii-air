// Shops → Orders and Payments in the portal (design §14; security doc SP-19; K6 P4). Orders by state,
// flag or search; one order with everything about it (items, people, timeline, bill, payment
// attempts with the masked gateway request and answer, callbacks, delivery, admin history); the
// payment queues (held, paid twice, refund owed, unmatched callbacks); and the money actions, each
// with a note the procedure writes to the audit log. Kidili holds no money (D-23): a refund is the
// seller's to make, and the portal records that they made it.
import {
  useInfiniteQuery, useMutation, useQuery, useQueryClient, type UseInfiniteQueryResult, type UseQueryResult,
} from '@tanstack/react-query';
import { api, call } from '@/api/client';
import type { components } from '@/api/schema';

export type OrderItem = components['schemas']['AdminOrderItem'];
export type OrderDetail = components['schemas']['AdminOrder'];
export type PaymentItem = components['schemas']['AdminPaymentItem'];
export type PaymentResultItem = components['schemas']['AdminPaymentResultItem'];
export type OrderLocation = components['schemas']['AdminOrderLocation'];
type OrderPage = components['schemas']['AdminOrderPage'];
type PaymentPage = components['schemas']['AdminPaymentPage'];
type ResultPage = components['schemas']['AdminPaymentResultPage'];

export const ORDER_STATUSES = [
  'AWAITING_PAYMENT', 'PAID', 'READY_FOR_PICKUP', 'SENT', 'DELIVERED', 'COMPLETED', 'CANCELLED', 'PROBLEM_RAISED', 'REFUNDED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const ORDER_FLAGS = ['REFUND_OWED', 'DOUBLE_PAID', 'HANDOVER_LOCKED'] as const;
export type OrderFlag = (typeof ORDER_FLAGS)[number];

const FLAG_LABELS: Record<string, string> = { REFUND_OWED: 'Refund owed', DOUBLE_PAID: 'Paid twice', HANDOVER_LOCKED: 'Handover locked' };
export const flagLabel = (flag: string): string => FLAG_LABELS[flag] ?? flag;

const HELD_REASONS: Record<string, string> = {
  AMOUNT_MISMATCH: 'The amount paid is not the bill’s amount',
  MERCHANT_MISMATCH: 'It was paid to another merchant code than the seller’s',
  AMOUNT_MISSING: 'The gateway gave no amount',
  MERCHANT_MISSING: 'The gateway gave no merchant code',
};
export const heldReasonLabel = (reason: string): string => HELD_REASONS[reason] ?? reason;

const CHANNELS: Record<string, string> = {
  MPESA: 'M-Pesa', MIXX: 'Mixx by Yas', AIRTEL: 'Airtel Money', HALOPESA: 'HaloPesa', AZAMPESA: 'Azam Pesa', TPESA: 'T-Pesa',
  JAMII_WALLET: 'Jamii Wallet', CARD: 'Card', QR: 'QR',
};
export const channelLabel = (channel: string): string => CHANNELS[channel] ?? channel;

export interface OrderFilters {
  q: string;
  status: OrderStatus | 'ANY';
  flag: OrderFlag | 'ANY';
}
export const DEFAULT_ORDER_FILTERS: OrderFilters = { q: '', status: 'ANY', flag: 'ANY' };

/** The Payments page's queues: what waits for an admin first. */
export const PAYMENT_QUEUES = ['HELD', 'DOUBLE_PAID', 'REFUND_OWED', 'UNMATCHED', 'ALL'] as const;
export type PaymentQueue = (typeof PAYMENT_QUEUES)[number];
const QUEUE_LABELS: Record<PaymentQueue, string> = {
  HELD: 'Held', DOUBLE_PAID: 'Paid twice', REFUND_OWED: 'Refund owed', UNMATCHED: 'Unmatched callbacks', ALL: 'All payments',
};
export const queueLabel = (queue: PaymentQueue): string => QUEUE_LABELS[queue];

const LIMIT = 25;
/** The sidebar and dashboard counts read one page: "50+" past that. */
const COUNT_PAGE = 50;

export const ordersKey = ['admin', 'orders'] as const;

export function useOrders(filters: OrderFilters): UseInfiniteQueryResult<OrderItem[]> {
  return useInfiniteQuery({
    queryKey: [...ordersKey, 'list', filters.q, filters.status, filters.flag],
    queryFn: ({ pageParam }) => call(api.GET('/api/v1/admin/orders', {
      params: {
        query: {
          limit: LIMIT,
          ...(pageParam ? { cursor: pageParam } : {}),
          ...(filters.q ? { q: filters.q } : {}),
          ...(filters.status === 'ANY' ? {} : { status: filters.status }),
          ...(filters.flag === 'ANY' ? {} : { flag: filters.flag }),
        },
      },
    })),
    initialPageParam: '',
    getNextPageParam: (page: OrderPage) => page.nextCursor ?? undefined,
    select: (data) => data.pages.flatMap((page) => page.items),
  });
}

export function useOrder(id: string): UseQueryResult<OrderDetail> {
  return useQuery({
    queryKey: [...ordersKey, 'one', id],
    queryFn: () => call(api.GET('/api/v1/admin/orders/{id}', { params: { path: { id } } })),
  });
}

/** One queue: attempts by state or by their order's flag. */
export function usePayments(queue: Exclude<PaymentQueue, 'UNMATCHED'>, enabled = true): UseInfiniteQueryResult<PaymentItem[]> {
  return useInfiniteQuery({
    queryKey: [...ordersKey, 'payments', queue],
    queryFn: ({ pageParam }) => call(api.GET('/api/v1/admin/payments', {
      params: {
        query: {
          limit: LIMIT,
          ...(pageParam ? { cursor: pageParam } : {}),
          ...(queue === 'HELD' ? { status: 'HELD' as const } : {}),
          ...(queue === 'DOUBLE_PAID' || queue === 'REFUND_OWED' ? { flag: queue } : {}),
        },
      },
    })),
    initialPageParam: '',
    getNextPageParam: (page: PaymentPage) => page.nextCursor ?? undefined,
    select: (data) => data.pages.flatMap((page) => page.items),
    enabled,
  });
}

/** Callbacks and status answers for no bill of ours. */
export function useUnmatchedResults(enabled = true): UseInfiniteQueryResult<PaymentResultItem[]> {
  return useInfiniteQuery({
    queryKey: [...ordersKey, 'results', 'UNMATCHED'],
    queryFn: ({ pageParam }) => call(api.GET('/api/v1/admin/payment-results', {
      params: { query: { limit: LIMIT, processing: 'UNMATCHED', ...(pageParam ? { cursor: pageParam } : {}) } },
    })),
    initialPageParam: '',
    getNextPageParam: (page: ResultPage) => page.nextCursor ?? undefined,
    select: (data) => data.pages.flatMap((page) => page.items),
    enabled,
  });
}

const countOf = (page: { items: unknown[]; nextCursor: string | null }) =>
  page.nextCursor ? `${COUNT_PAGE}+` : String(page.items.length);

/** What waits for an admin (dashboard tile, sidebar): held payments, refunds owed, unmatched callbacks. */
export function usePaymentsWaiting(): UseQueryResult<{ held: string; refundOwed: string; unmatched: string; any: boolean }> {
  return useQuery({
    queryKey: [...ordersKey, 'waiting'],
    queryFn: async () => {
      const [held, owed, unmatched] = await Promise.all([
        call(api.GET('/api/v1/admin/payments', { params: { query: { status: 'HELD', limit: COUNT_PAGE } } })),
        call(api.GET('/api/v1/admin/orders', { params: { query: { flag: 'REFUND_OWED', limit: COUNT_PAGE } } })),
        call(api.GET('/api/v1/admin/payment-results', { params: { query: { processing: 'UNMATCHED', limit: COUNT_PAGE } } })),
      ]);
      return {
        held: countOf(held), refundOwed: countOf(owed), unmatched: countOf(unmatched),
        any: held.items.length + owed.items.length + unmatched.items.length > 0,
      };
    },
    refetchInterval: 60_000,
  });
}

// ── Actions (each with a note; the procedure writes the audit row) ──

export type OrderActionName = 'resolvePayment' | 'decideProblem' | 'recordRefund' | 'unlockHandover';

export interface OrderActionInput {
  note: string;
  /** resolvePayment: settle (true) or fail (false); decideProblem: refunded (true) or completed (false). */
  yes?: boolean;
  /** resolvePayment: the held attempt. */
  attemptId?: string;
}

const ACTIONS: Record<OrderActionName, (orderId: string, input: OrderActionInput) => Promise<unknown>> = {
  resolvePayment: (_orderId, { attemptId, yes, note }) =>
    call(api.POST('/api/v1/admin/payments/{id}/resolve', { params: { path: { id: attemptId! } }, body: { succeeded: !!yes, note } })),
  decideProblem: (orderId, { yes, note }) =>
    call(api.POST('/api/v1/admin/orders/{id}/problem/decide', { params: { path: { id: orderId } }, body: { refunded: !!yes, note } })),
  recordRefund: (orderId, { note }) =>
    call(api.POST('/api/v1/admin/orders/{id}/refund-recorded', { params: { path: { id: orderId } }, body: { note } })),
  unlockHandover: (orderId, { note }) =>
    call(api.POST('/api/v1/admin/orders/{id}/handover/unlock', { params: { path: { id: orderId } }, body: { note } })),
};

export function useOrderAction(action: OrderActionName, orderId: string) {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: (input: OrderActionInput) => ACTIONS[action](orderId, input),
    onSuccess: () => queries.invalidateQueries({ queryKey: ordersKey }),
  });
}

/** The agent's location trail: only after a problem was raised; every look is in the audit log (SP-15). */
export function useOrderLocations(orderId: string) {
  return useMutation({
    mutationFn: () => call(api.POST('/api/v1/admin/orders/{id}/locations', { params: { path: { id: orderId } } })),
  });
}
