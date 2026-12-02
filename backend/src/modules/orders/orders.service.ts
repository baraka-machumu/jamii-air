// Cart, checkout and orders (design §4–§6, §10; Kidili K6c). The procedures hold the rules and the
// refusals; this layer shapes responses (camelCase, media URLs), asks the gateway for the bill after
// checkout commits, and publishes what changed (OrderNotifier).
import { Injectable } from '@nestjs/common';
import { ApiError } from '../../common/errors/api-error.js';
import { idempotency } from '../../common/idempotency/idempotency-key.js';
import { clampLimit, decodeCursor, type Page, toPage } from '../../common/pagination/cursor.js';
import {
  type CartGroupRow, type OrderListRow, type OrderRow, OrdersProcedures,
} from '../../infrastructure/db-procedures/orders.procedures.js';
import { normaliseMsisdn } from '../../infrastructure/payments/callback-fields.js';
import { MediaUrls } from '../../infrastructure/storage/media-urls.js';
import type { ProductCover } from '../shops/shops.dto.js';
import { PaymentEngine } from '../payments/payment-engine.js';
import { CHANNEL_NAMES } from '../payments/payments.dto.js';
import { HandoverCodes } from './handover-codes.js';
import { OrderNotifier } from './order-notifier.js';
import {
  type Cart, type CartItemState, type CheckoutDto, type HandoverCode, type Order, type OrderCard, type OrderEvents, type OrderPerson,
  ORDER_STATUSES, type OrdersQuery, type Sales, type SalesFigures, type SalesQuery,
} from './orders.dto.js';

/** Midnight starting a calendar day in Tanzania (UTC+3 all year), `plusDays` later. */
export function startOfDay(day: string, plusDays = 0): Date {
  const d = new Date(`${day}T00:00:00+03:00`);
  d.setUTCDate(d.getUTCDate() + plusDays);
  return d;
}

interface CoverJson { blurhash: string | null; feedKey: string | null; thumbKey: string | null; width: number | null; height: number | null }
interface PersonJson { id: string; username: string; displayName: string | null; avatarKey: string | null }

@Injectable()
export class OrdersService {
  constructor(
    private readonly procedures: OrdersProcedures,
    private readonly payments: PaymentEngine,
    private readonly codes: HandoverCodes,
    private readonly notifier: OrderNotifier,
    private readonly urls: MediaUrls,
  ) {}

  // ── Cart ──

  async cart(viewerId: string): Promise<Cart> {
    const shops = (await this.procedures.cart(viewerId)).map((g) => this.toCartShop(g));
    return { shops, lineCount: shops.reduce((n, s) => n + s.lineCount, 0) };
  }

  async setItem(viewerId: string, optionId: string, quantity: number): Promise<CartItemState> {
    const r = await this.procedures.setCartItem(viewerId, optionId, quantity);
    return { optionId, quantity: r.quantity ?? 0, lineCount: r.line_count ?? 0 };
  }

  clearShop(viewerId: string, sellerId: string): Promise<number> {
    return this.procedures.clearCartShop(viewerId, sellerId);
  }

  // ── Checkout (design §5.2) ──

  async checkout(viewerId: string, dto: CheckoutDto, idempotencyKey: string | undefined): Promise<Order> {
    this.payments.assertOn();
    const msisdn = normaliseMsisdn(dto.phone);
    if (!msisdn) throw new ApiError(400, 'CHECKOUT_INVALID', 'The phone number is not a Tanzanian mobile number.');
    const address = dto.fulfilment === 'DELIVERY' && dto.address
      ? { text: dto.address.text.trim(), region: dto.address.region?.trim() || null, landmark: dto.address.landmark?.trim() || null,
        lat: dto.address.lat ?? null, lng: dto.address.lng ?? null }
      : null;
    const input = { sellerId: dto.sellerId, fulfilment: dto.fulfilment, address, phone: `+${msisdn}`, note: dto.note?.trim() || null };
    const { key, requestHash } = idempotency(idempotencyKey, input);
    const placed = await this.procedures.place(viewerId, input, key, requestHash);
    if (!placed.replayed) {
      // The seller too: their Transactions list shows the order from now (K6 P8).
      this.notifier.order({ orderId: placed.orderId, number: placed.number, status: 'AWAITING_PAYMENT', to: [viewerId, dto.sellerId] });
      // After commit: the bill (G1). A failure leaves it PENDING for the worker; the app shows
      // "Getting your payment ready…" and hears order.updated when it is ready.
      await this.payments.issueBill(placed.billId);
    }
    return this.get(viewerId, placed.orderId);
  }

  // ── Orders ──

  async list(viewerId: string, q: OrdersQuery): Promise<Page<OrderCard>> {
    const size = clampLimit(q.limit);
    const statuses = q.status ? q.status.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean) : null;
    if (statuses?.some((s) => !(ORDER_STATUSES as readonly string[]).includes(s))) throw new ApiError(400, 'INVALID_FILTER');
    const from = q.from ? startOfDay(q.from) : null;
    const to = q.to ? startOfDay(q.to, 1) : null;
    const rows = await this.procedures.list(viewerId, q.role === 'seller' ? 'SELLER' : 'BUYER', statuses, decodeCursor(q.cursor), size, from, to);
    return toPage(rows, size, (r) => ({ time: r.created_at!, id: r.order_id! }), (r) => this.toCard(r));
  }

  /** My shop → Sales summary: totals per day and for the range (K6 P8). */
  async sales(viewerId: string, q: SalesQuery): Promise<Sales> {
    const rows = await this.procedures.sales(viewerId, q.from, q.to);
    const days = rows.map((r) => ({
      day: r.day!, ordersPlaced: r.orders_placed ?? 0, ordersPaid: r.orders_paid ?? 0, payments: r.payments ?? 0,
      receivedTzs: r.received_tzs ?? 0, ordersCancelled: r.orders_cancelled ?? 0, ordersDelivered: r.orders_delivered ?? 0,
    }));
    const sum = (k: keyof SalesFigures) => days.reduce((n, d) => n + d[k], 0);
    return {
      from: q.from, to: q.to, days,
      totals: {
        ordersPlaced: sum('ordersPlaced'), ordersPaid: sum('ordersPaid'), payments: sum('payments'), receivedTzs: sum('receivedTzs'),
        ordersCancelled: sum('ordersCancelled'), ordersDelivered: sum('ordersDelivered'),
      },
    };
  }

  async get(viewerId: string, orderId: string): Promise<Order> {
    return this.toOrder(await this.procedures.get(viewerId, orderId));
  }

  async events(viewerId: string, orderId: string, after = 0, limit = 100): Promise<OrderEvents> {
    const rows = await this.procedures.events(viewerId, orderId, after, limit);
    return {
      items: rows.map((e) => ({
        seq: e.seq!, kind: e.kind!, status: e.status!, actor: e.actor!, note: e.note, data: (e.data as Record<string, unknown> | null) ?? null,
        at: e.at!.toISOString(),
      })),
    };
  }

  async handoverCode(viewerId: string, orderId: string): Promise<HandoverCode> {
    const r = await this.procedures.handoverCode(viewerId, orderId);
    return { code: r.sealed ? this.codes.open(r.sealed) : null, locked: r.locked };
  }

  async retryBill(viewerId: string, orderId: string): Promise<Order> {
    await this.payments.retryBill(viewerId, orderId);
    return this.get(viewerId, orderId);
  }

  // ── The order's life (design §6.1, §10) ──

  async cancelUnpaid(viewerId: string, orderId: string): Promise<Order> {
    const r = await this.procedures.cancelUnpaid(viewerId, orderId);
    this.notifier.order({ orderId, status: r.status, seq: r.seq, to: [r.buyer_id, r.seller_id] });
    return this.get(viewerId, orderId);
  }

  async markReady(viewerId: string, orderId: string): Promise<Order> {
    const r = await this.procedures.markReady(viewerId, orderId);
    this.notifier.order({ orderId, status: r.order_status, seq: r.seq, to: [r.buyer_id, viewerId] });
    await this.notifier.push(r.notification_id);
    return this.get(viewerId, orderId);
  }

  async sellerCancel(viewerId: string, orderId: string, reason: string): Promise<Order> {
    const r = await this.procedures.sellerCancel(viewerId, orderId, reason.trim());
    this.notifier.order({ orderId, status: r.order_status, flags: r.flags, seq: r.seq, to: [r.buyer_id, viewerId, r.agent_id] });
    await this.notifier.push(r.notification_id);
    return this.get(viewerId, orderId);
  }

  async confirmReceived(viewerId: string, orderId: string): Promise<Order> {
    const r = await this.procedures.confirmReceived(viewerId, orderId);
    this.notifier.order({ orderId, status: r.order_status, seq: r.seq, to: [viewerId, r.seller_id] });
    await this.notifier.push(r.notification_id);
    return this.get(viewerId, orderId);
  }

  async raiseProblem(viewerId: string, orderId: string, details: string): Promise<Order> {
    const r = await this.procedures.raiseProblem(viewerId, orderId, details.trim());
    this.notifier.order({ orderId, status: r.order_status, seq: r.seq, to: [viewerId, r.seller_id] });
    await this.notifier.push(r.notification_id);
    return this.get(viewerId, orderId);
  }

  // ── Shapes ──

  private cover(c: unknown): ProductCover | null {
    if (!c) return null;
    const j = c as CoverJson;
    return { url: this.urls.of(j.feedKey), thumbUrl: this.urls.of(j.thumbKey), blurhash: j.blurhash, width: j.width, height: j.height };
  }

  person(p: unknown): OrderPerson | null {
    if (!p) return null;
    const j = p as PersonJson;
    return { id: j.id, username: j.username, displayName: j.displayName, avatarUrl: this.urls.of(j.avatarKey) };
  }

  private toCartShop(g: CartGroupRow) {
    type LineJson = { optionId: string; productId: string; name: string; optionLabel: string; cover: unknown; priceTzs: number;
      addedPriceTzs: number; quantity: number; stockLeft: number; flags: string[] };
    return {
      sellerId: g.seller_id!, shopName: g.shop_name!, username: g.shop_username!, avatarUrl: this.urls.of(g.shop_avatar_key),
      deliveryFeeTzs: g.delivery_fee_tzs ?? 0, pickupAvailable: g.pickup_available ?? false,
      lines: ((g.lines ?? []) as unknown as LineJson[]).map((l) => ({
        optionId: l.optionId, productId: l.productId, name: l.name, optionLabel: l.optionLabel, cover: this.cover(l.cover),
        priceTzs: Number(l.priceTzs), addedPriceTzs: Number(l.addedPriceTzs), quantity: l.quantity, stockLeft: l.stockLeft, flags: l.flags ?? [],
      })),
      itemsTzs: g.items_tzs ?? 0, lineCount: g.line_count ?? 0, canCheckout: g.can_checkout ?? false,
    };
  }

  private shop(s: unknown) {
    if (!s) return null;
    const j = s as { sellerId: string; shopName: string; region?: string; username?: string; avatarKey?: string | null };
    return {
      sellerId: j.sellerId, shopName: j.shopName,
      ...(j.region !== undefined ? { region: j.region } : {}),
      ...(j.username !== undefined ? { username: j.username } : {}),
      ...(j.avatarKey !== undefined ? { avatarUrl: this.urls.of(j.avatarKey) } : {}),
    };
  }

  private toCard(r: OrderListRow): OrderCard {
    const first = r.first_item as { name: string; optionLabel: string; cover: unknown; quantity: number } | null;
    return {
      id: r.order_id!, number: r.number!, status: r.status!, fulfilment: r.fulfilment!, flags: r.flags ?? [], totalTzs: r.total_tzs!,
      itemCount: r.item_count ?? 0,
      firstItem: first ? { name: first.name, optionLabel: first.optionLabel, cover: this.cover(first.cover), quantity: first.quantity } : null,
      shop: this.shop(r.shop), buyer: this.person(r.buyer), deliveryStatus: r.delivery_status, createdAt: r.created_at!.toISOString(),
      paidAt: r.paid_at?.toISOString() ?? null, paidChannel: r.paid_channel,
      paidChannelName: r.paid_channel ? CHANNEL_NAMES[r.paid_channel] ?? r.paid_channel : null,
    };
  }

  private toOrder(r: OrderRow): Order {
    type ItemJson = { productId: string | null; optionId: string | null; name: string; optionLabel: string; cover: unknown; priceTzs: number; quantity: number };
    type DeliveryJson = { status: string; agent: unknown; agentIsSeller: boolean; assignedAt: string | null; collectedAt: string | null;
      startedAt: string | null; deliveredAt: string | null; failedAt: string | null; failReason: string | null };
    const d = r.delivery as DeliveryJson | null;
    const bill = r.bill as { status: string; reference: string; qrPayload: string | null; amountTzs: number } | null;
    const iso = (t: Date | null) => t?.toISOString() ?? null;
    return {
      id: r.order_id!, number: r.number!, myRole: r.my_role!, status: r.status!, fulfilment: r.fulfilment!, flags: r.flags ?? [],
      itemsTzs: r.items_tzs!, deliveryTzs: r.delivery_tzs!, totalTzs: r.total_tzs!,
      address: (r.address as Order['address']) ?? null, phone: r.phone, note: r.note,
      paymentDueAt: iso(r.payment_due_at), paidAt: iso(r.paid_at), readyAt: iso(r.ready_at), sentAt: iso(r.sent_at),
      deliveredAt: iso(r.delivered_at), completedAt: iso(r.completed_at), cancelledAt: iso(r.cancelled_at), cancelledBy: r.cancelled_by,
      cancelReason: r.cancel_reason, problemAt: iso(r.problem_at), problemDetails: r.problem_details, refundedAt: iso(r.refunded_at),
      createdAt: r.created_at!.toISOString(),
      items: ((r.items ?? []) as unknown as ItemJson[]).map((i) => ({
        productId: i.productId, optionId: i.optionId, name: i.name, optionLabel: i.optionLabel, cover: this.cover(i.cover),
        priceTzs: Number(i.priceTzs), quantity: i.quantity,
      })),
      shop: this.shop(r.shop), buyer: this.person(r.buyer),
      delivery: d ? {
        status: d.status, agent: this.person(d.agent), agentIsSeller: d.agentIsSeller ?? false, assignedAt: d.assignedAt, collectedAt: d.collectedAt,
        startedAt: d.startedAt, deliveredAt: d.deliveredAt, failedAt: d.failedAt, failReason: d.failReason,
      } : null,
      bill: bill ? { status: bill.status, reference: bill.reference, qrPayload: bill.qrPayload, amountTzs: Number(bill.amountTzs) } : null,
      handoverAvailable: r.handover_available ?? false, lastSeq: r.last_seq,
    };
  }
}
