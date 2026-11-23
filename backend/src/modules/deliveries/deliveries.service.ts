// Delivery agents and deliveries (design §9; BR-SH-17…19; security doc SP-08, SP-15, SP-16). Rules
// and refusals are the procedures'; this layer hashes the handover code, keeps the agent's last point
// in Redis, publishes delivery events after commit (location at most every 10 s) and queues pushes.
import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { ApiError } from '../../common/errors/api-error.js';
import { DeliveriesProcedures, type LocationPoint } from '../../infrastructure/db-procedures/deliveries.procedures.js';
import { SellersProcedures } from '../../infrastructure/db-procedures/sellers.procedures.js';
import { REDIS } from '../../infrastructure/queue/queue.module.js';
import { MediaUrls } from '../../infrastructure/storage/media-urls.js';
import { HandoverCodes } from '../orders/handover-codes.js';
import { OrderNotifier } from '../orders/order-notifier.js';
import type { Order } from '../orders/orders.dto.js';
import { OrdersService } from '../orders/orders.service.js';
import type {
  AgentInviteAnswer, AgentShops, DeliveryLocation, HandoverResult, InvitedAgent, LocationsKept, MyDeliveries, RemovedAgent, ShopAgents,
} from './deliveries.dto.js';

/** The latest point lives 10 minutes in Redis; the live event goes out at most every 10 s (design §9.3, SP-15). */
const LAST_POINT_TTL_S = 600;
const PUBLISH_EVERY_MS = 10_000;

@Injectable()
export class DeliveriesService {
  constructor(
    private readonly procedures: DeliveriesProcedures,
    private readonly sellers: SellersProcedures,
    private readonly orders: OrdersService,
    private readonly codes: HandoverCodes,
    private readonly notifier: OrderNotifier,
    private readonly urls: MediaUrls,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  // ── Agents (seller) ──

  async agents(viewerId: string): Promise<ShopAgents> {
    const rows = await this.procedures.shopAgents(viewerId);
    return {
      items: rows.map((r) => ({
        userId: r.user_id!, username: r.username!, displayName: r.display_name, avatarUrl: this.urls.of(r.avatar_key), status: r.status!,
        invitedAt: r.invited_at!.toISOString(), answeredAt: r.answered_at?.toISOString() ?? null, openDeliveries: r.open_deliveries ?? 0,
      })),
    };
  }

  async invite(viewerId: string, username: string): Promise<InvitedAgent> {
    const r = await this.procedures.inviteAgent(viewerId, username.trim().replace(/^@/, ''));
    if (r.status === 'INVITED') {
      const shop = await this.sellers.mine(viewerId).catch(() => null);
      this.notifier.agentInvite(r.user_id!, viewerId, shop?.shop_name ?? null);
      await this.notifier.push(r.notification_id);
    }
    return { userId: r.user_id!, status: r.status! };
  }

  async remove(viewerId: string, userId: string): Promise<RemovedAgent> {
    const rows = await this.procedures.removeAgent(viewerId, userId);
    for (const r of rows) this.notifier.delivery([viewerId, userId], { orderId: r.order_id, status: r.delivery_status, agentId: null, seq: r.seq });
    return { returned: rows.length };
  }

  // ── Agents (the agent) ──

  async myShops(viewerId: string): Promise<AgentShops> {
    const rows = await this.procedures.myShops(viewerId);
    return {
      items: rows.map((r) => ({
        sellerId: r.seller_id!, shopName: r.shop_name!, username: r.username!, avatarUrl: this.urls.of(r.avatar_key), status: r.status!,
        invitedAt: r.invited_at!.toISOString(), answeredAt: r.answered_at?.toISOString() ?? null,
      })),
    };
  }

  async answer(viewerId: string, sellerId: string, accept: boolean): Promise<AgentInviteAnswer> {
    const r = await this.procedures.answerInvite(viewerId, sellerId, accept);
    return { sellerId: r.seller_id!, status: r.status! };
  }

  async mine(viewerId: string, all: boolean): Promise<MyDeliveries> {
    const rows = await this.procedures.mine(viewerId, !all);
    return {
      items: rows.map((r) => ({
        orderId: r.order_id!, number: r.number!, deliveryStatus: r.delivery_status!, orderStatus: r.order_status!,
        shop: (r.shop as { sellerId: string; shopName: string } | null) ?? null, buyer: this.orders.person(r.buyer), phone: r.phone,
        address: (r.address as MyDeliveries['items'][number]['address']) ?? null, itemCount: r.item_count ?? 0,
        assignedAt: r.assigned_at?.toISOString() ?? null, updatedAt: r.updated_at!.toISOString(),
      })),
    };
  }

  // ── A delivery's steps ──

  async assign(viewerId: string, orderId: string, dto: { agentId?: string; self?: boolean }): Promise<Order> {
    if (dto.self === Boolean(dto.agentId)) throw new ApiError(400, 'VALIDATION_FAILED', 'Give agentId, or self: true.');
    const r = await this.procedures.assign(viewerId, orderId, dto.self ? null : dto.agentId!);
    this.notifier.delivery([r.buyer_id, viewerId, r.agent_id], { orderId, status: r.delivery_status, agentId: r.agent_id, seq: r.seq });
    await this.notifier.push(r.notification_id);
    return this.orders.get(viewerId, orderId);
  }

  async collected(viewerId: string, orderId: string): Promise<Order> {
    const r = await this.procedures.collected(viewerId, orderId);
    this.notifier.delivery([r.buyer_id, r.seller_id, viewerId], { orderId, status: r.delivery_status, agentId: viewerId, seq: r.seq });
    this.notifier.order({ orderId, status: r.order_status, seq: r.seq, to: [r.buyer_id, r.seller_id, viewerId] });
    await this.notifier.push(r.notification_id);
    return this.orders.get(viewerId, orderId);
  }

  async markSent(viewerId: string, orderId: string): Promise<Order> {
    const r = await this.procedures.markSent(viewerId, orderId);
    this.notifier.delivery([r.buyer_id, viewerId], { orderId, status: r.delivery_status, agentId: viewerId, seq: r.seq });
    this.notifier.order({ orderId, status: r.order_status, seq: r.seq, to: [r.buyer_id, viewerId] });
    await this.notifier.push(r.notification_id);
    return this.orders.get(viewerId, orderId);
  }

  async start(viewerId: string, orderId: string): Promise<Order> {
    const r = await this.procedures.start(viewerId, orderId);
    this.notifier.delivery([r.buyer_id, r.seller_id, viewerId], { orderId, status: r.delivery_status, agentId: viewerId, seq: r.seq });
    return this.orders.get(viewerId, orderId);
  }

  async failed(viewerId: string, orderId: string, reason: string): Promise<Order> {
    const r = await this.procedures.failed(viewerId, orderId, reason.trim());
    await this.redis.del(lastPointKey(orderId));
    this.notifier.delivery([r.buyer_id, r.seller_id, viewerId], { orderId, status: r.delivery_status, agentId: viewerId, seq: r.seq });
    await this.notifier.push(r.notification_id);
    return this.orders.get(viewerId, orderId);
  }

  async handover(viewerId: string, orderId: string, code: string): Promise<HandoverResult> {
    const r = await this.procedures.handover(viewerId, orderId, this.codes.hash(code));
    if (r.result === 'DELIVERED') {
      await this.redis.del(lastPointKey(orderId));
      this.notifier.delivery([r.buyer_id, r.seller_id, viewerId], { orderId, status: 'DELIVERED', agentId: viewerId, seq: r.seq });
      this.notifier.order({ orderId, status: r.order_status, seq: r.seq, to: [r.buyer_id, r.seller_id, viewerId] });
    } else if (r.result === 'LOCKED') {
      this.notifier.order({ orderId, status: r.order_status, flags: ['HANDOVER_LOCKED'], seq: r.seq, to: [r.buyer_id, r.seller_id, viewerId] });
    }
    await this.notifier.push(r.notification_ids ?? []);
    return { result: r.result!, triesLeft: r.result === 'WRONG_CODE' ? r.tries_left : null };
  }

  async unlockHandover(viewerId: string, orderId: string): Promise<Order> {
    const r = await this.procedures.unlockHandover(viewerId, orderId);
    const order = await this.orders.get(viewerId, orderId);
    this.notifier.order({ orderId, status: order.status, flags: order.flags, seq: r.seq, to: [viewerId, order.buyer?.id, order.delivery?.agent?.id] });
    return order;
  }

  // ── Location (design §9.3; SP-15) ──

  async addLocations(viewerId: string, orderId: string, points: LocationPoint[]): Promise<LocationsKept> {
    const r = await this.procedures.addLocations(viewerId, orderId, points);
    const kept = r.kept ?? 0;
    if (kept > 0 && r.lat !== null && r.lng !== null && r.at) {
      const point = { orderId, lat: r.lat, lng: r.lng, accuracyM: r.accuracy_m ?? 0, at: r.at.toISOString() };
      await this.redis.set(lastPointKey(orderId), JSON.stringify(point), 'EX', LAST_POINT_TTL_S);
      if (await this.redis.set(`delivery:${orderId}:published`, '1', 'PX', PUBLISH_EVERY_MS, 'NX')) {
        this.notifier.location([r.buyer_id, r.seller_id], point);
      }
    }
    return { kept };
  }

  async location(viewerId: string, orderId: string): Promise<DeliveryLocation> {
    const r = await this.procedures.location(viewerId, orderId);
    const distanceM = r.lat !== null && r.lng !== null && r.destination_lat !== null && r.destination_lng !== null
      ? Math.round(haversineM(r.lat, r.lng, r.destination_lat, r.destination_lng)) : null;
    return {
      orderId, deliveryStatus: r.delivery_status!, lat: r.lat, lng: r.lng, accuracyM: r.accuracy_m, at: r.at?.toISOString() ?? null, distanceM,
    };
  }
}

const lastPointKey = (orderId: string) => `delivery:${orderId}:last`;

/** Great-circle distance in metres. */
export function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
