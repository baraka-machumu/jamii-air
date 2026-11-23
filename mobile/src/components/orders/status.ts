// How an order's state reads and what colour it carries (BR-SH-10; design §6.1, §9.2), and which of
// its events make the timeline (App Flow §16.8 step 6: Paid → Agent assigned → Collected → On the
// way → Delivered). The words are in `orders.status.*`, `orders.delivery.*`, `orders.flag.*` and
// `orders.event.*`.
import type { OrderEvent } from '@/api/orders';
import type { Palette } from '@/theme/tokens';

export function statusColor(status: string, colors: Palette): string {
  switch (status) {
    case 'AWAITING_PAYMENT': return colors.textMuted;
    case 'CANCELLED': case 'PROBLEM_RAISED': return colors.danger;
    case 'DELIVERED': case 'COMPLETED': case 'REFUNDED': return colors.success;
    default: return colors.primary;
  }
}

/** Events the timeline shows, by `KIND.STATUS`; the rest (bill issued, wrong code…) are bookkeeping. */
const SHOWN: ReadonlySet<string> = new Set([
  'ORDER.AWAITING_PAYMENT', 'PAYMENT.FAILED', 'PAYMENT.EXPIRED', 'PAYMENT.HELD', 'ORDER.PAID', 'ORDER.PAID_LATE',
  'PAYMENT.DOUBLE_PAID', 'PAYMENT.PAID_LATE_NO_STOCK', 'ORDER.READY_FOR_PICKUP', 'DELIVERY.ASSIGNED', 'DELIVERY.COLLECTED',
  'DELIVERY.ON_THE_WAY', 'DELIVERY.FAILED', 'DELIVERY.HANDOVER_LOCKED', 'DELIVERY.HANDOVER_UNLOCKED', 'ORDER.DELIVERED',
  'ORDER.COMPLETED', 'ORDER.CANCELLED', 'ORDER.PROBLEM_RAISED', 'ORDER.REFUNDED', 'ORDER.REFUND_RECORDED',
]);

/** The translation key for an event, or null when the timeline leaves it out. */
export function eventKey(event: Pick<OrderEvent, 'kind' | 'status' | 'data'>): string | null {
  const id = `${event.kind}.${event.status}`;
  if (!SHOWN.has(id)) return null;
  // Marked as sent by a seller delivering without the app (design §9.1).
  if (id === 'DELIVERY.COLLECTED' && event.data?.markedSent) return 'orders.event.MARKED_SENT';
  return `orders.event.${event.kind}_${event.status}`;
}
