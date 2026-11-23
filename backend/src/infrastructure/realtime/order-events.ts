// Live order, payment and delivery events (design §7.2, §7.3; security doc SP-14). Published after
// the procedure that made the change has committed, to the `user:<id>` rooms the chat gateway puts
// each socket in, through the same Redis adapter. The emitter publishes straight to Redis, so the
// worker (which has no Socket.IO server) uses the same code as the API. Best effort: an app that
// missed one catches up from GET /orders/:id/events?after=<seq>.
//
// Payloads carry ids and states, never an address, phone number or items.
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Emitter } from '@socket.io/redis-emitter';
import type { Redis } from 'ioredis';
import { REDIS } from '../queue/queue.module.js';

export interface OrderUpdated {
  orderId: string;
  number: number | null;
  status: string | null;
  flags: string[];
  seq: number | null;
  at: string;
}

export interface PaymentUpdated {
  attemptId: string;
  orderId: string;
  status: string;
  message: string | null;
  seq: number | null;
  at: string;
}

export interface DeliveryUpdated {
  orderId: string;
  status: string;
  /** The app fetches the order for the agent's name and photo. */
  agentId: string | null;
  seq: number | null;
  at: string;
}

export interface DeliveryLocation {
  orderId: string;
  lat: number;
  lng: number;
  accuracyM: number;
  at: string;
}

export interface AgentInvite {
  sellerId: string;
  shopName: string | null;
}

interface Events {
  'order.updated': OrderUpdated;
  'payment.updated': PaymentUpdated;
  'delivery.updated': DeliveryUpdated;
  'delivery.location': DeliveryLocation;
  'agent.invite': AgentInvite;
}

@Injectable()
export class OrderEvents {
  private readonly logger = new Logger(OrderEvents.name);
  private readonly emitter: Emitter;

  constructor(@Inject(REDIS) redis: Redis) {
    this.emitter = new Emitter(redis);
  }

  /** To each of these people (nulls and repeats skipped). Never throws: the state is already saved. */
  to<E extends keyof Events>(userIds: (string | null | undefined)[], event: E, payload: Events[E]): void {
    const rooms = [...new Set(userIds.filter((id): id is string => Boolean(id)))].map((id) => `user:${id}`);
    if (rooms.length === 0) return;
    try {
      this.emitter.to(rooms).emit(event, payload);
    } catch (error) {
      this.logger.warn({ event, err: error }, 'live event not published');
    }
  }
}
