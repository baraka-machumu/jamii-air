// After an order, payment or delivery procedure has committed: the live events (design §7.2) to the
// people concerned, and the pushes for the notifications it created (design §12). Both are best
// effort — the state is saved, the app catches up from GET /orders/:id/events, and a lost push job
// is not retried here. Used by the API and the worker alike.
import { Injectable } from '@nestjs/common';
import { NotificationJobs } from '../../infrastructure/queue/queue.module.js';
import { OrderEvents } from '../../infrastructure/realtime/order-events.js';

export interface OrderChange {
  orderId: string | null | undefined;
  number?: number | null;
  status?: string | null;
  flags?: string[] | null;
  seq?: number | null;
  /** Who receives order.updated: buyer, seller, agent. */
  to: (string | null | undefined)[];
}

@Injectable()
export class OrderNotifier {
  constructor(
    private readonly events: OrderEvents,
    private readonly jobs: NotificationJobs,
  ) {}

  order(c: OrderChange): void {
    if (!c.orderId) return;
    this.events.to(c.to, 'order.updated', {
      orderId: c.orderId, number: c.number ?? null, status: c.status ?? null, flags: c.flags ?? [], seq: c.seq ?? null, at: now(),
    });
  }

  payment(buyerId: string | null | undefined, p: { attemptId: string | null | undefined; orderId: string | null | undefined; status: string | null | undefined;
    message?: string | null; seq?: number | null }): void {
    if (!p.attemptId || !p.orderId || !p.status) return;
    this.events.to([buyerId], 'payment.updated', {
      attemptId: p.attemptId, orderId: p.orderId, status: p.status, message: p.message ?? null, seq: p.seq ?? null, at: now(),
    });
  }

  delivery(to: (string | null | undefined)[], d: { orderId: string | null | undefined; status: string | null | undefined; agentId?: string | null;
    seq?: number | null }): void {
    if (!d.orderId || !d.status) return;
    this.events.to(to, 'delivery.updated', { orderId: d.orderId, status: d.status, agentId: d.agentId ?? null, seq: d.seq ?? null, at: now() });
  }

  location(to: (string | null | undefined)[], p: { orderId: string; lat: number; lng: number; accuracyM: number; at: string }): void {
    this.events.to(to, 'delivery.location', p);
  }

  agentInvite(userId: string, sellerId: string, shopName: string | null): void {
    this.events.to([userId], 'agent.invite', { sellerId, shopName });
  }

  /** Queue the pushes; NotificationJobs logs and swallows its own failures. */
  async push(...ids: (string | null | undefined | (string | null)[])[]): Promise<void> {
    for (const id of ids.flat()) await this.jobs.push(id);
  }
}

const now = () => new Date().toISOString();
