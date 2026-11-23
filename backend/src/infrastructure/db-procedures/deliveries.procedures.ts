import { Injectable } from '@nestjs/common';
import { addDeliveryLocations } from '../../generated/prisma/sql/addDeliveryLocations.js';
import { answerAgentInvite } from '../../generated/prisma/sql/answerAgentInvite.js';
import { assignDelivery } from '../../generated/prisma/sql/assignDelivery.js';
import { deliveryCollected } from '../../generated/prisma/sql/deliveryCollected.js';
import { deliveryFailed } from '../../generated/prisma/sql/deliveryFailed.js';
import { deliveryHandover } from '../../generated/prisma/sql/deliveryHandover.js';
import { deliveryStart } from '../../generated/prisma/sql/deliveryStart.js';
import { getDeliveryLocation } from '../../generated/prisma/sql/getDeliveryLocation.js';
import { getMyAgentShops } from '../../generated/prisma/sql/getMyAgentShops.js';
import { getMyDeliveries } from '../../generated/prisma/sql/getMyDeliveries.js';
import { getShopAgents } from '../../generated/prisma/sql/getShopAgents.js';
import { inviteShopAgent } from '../../generated/prisma/sql/inviteShopAgent.js';
import { maintPurgeDeliveryLocations } from '../../generated/prisma/sql/maintPurgeDeliveryLocations.js';
import { removeShopAgent } from '../../generated/prisma/sql/removeShopAgent.js';
import { sellerMarkSent } from '../../generated/prisma/sql/sellerMarkSent.js';
import { sellerUnlockHandover } from '../../generated/prisma/sql/sellerUnlockHandover.js';
import { ProcedureRunner } from './procedure-runner.js';

export type ShopAgentRow = getShopAgents.Result;
export type AgentShopRow = getMyAgentShops.Result;
export type MyDeliveryRow = getMyDeliveries.Result;

/** Settings the procedures take as parameters (design §9; SP-15, SP-16). */
export const DELIVERY_SETTINGS = {
  maxAgents: 20,
  maxPointAgeSeconds: 120,
  maxAccuracyM: 200,
  handoverTries: 5,
  keepLocationsDays: 7,
} as const;

export interface LocationPoint {
  at: string;
  lat: number;
  lng: number;
  accuracyM: number;
}

/** Shop agents and deliveries (Schema §30; design §9). */
@Injectable()
export class DeliveriesProcedures {
  constructor(private readonly db: ProcedureRunner) {}

  inviteAgent(viewerId: string, username: string) {
    return this.db.one('fn_invite_shop_agent', inviteShopAgent(viewerId, username, DELIVERY_SETTINGS.maxAgents));
  }

  answerInvite(viewerId: string, sellerId: string, accept: boolean) {
    return this.db.one('fn_answer_agent_invite', answerAgentInvite(viewerId, sellerId, accept));
  }

  removeAgent(viewerId: string, userId: string) {
    return this.db.rows('fn_remove_shop_agent', removeShopAgent(viewerId, userId));
  }

  shopAgents(viewerId: string) {
    return this.db.rows('fn_get_shop_agents', getShopAgents(viewerId));
  }

  myShops(viewerId: string) {
    return this.db.rows('fn_get_my_agent_shops', getMyAgentShops(viewerId));
  }

  /** agentId null: the seller delivers themselves. */
  assign(viewerId: string, orderId: string, agentId: string | null) {
    return this.db.one('fn_assign_delivery', assignDelivery(viewerId, orderId, agentId));
  }

  collected(viewerId: string, orderId: string) {
    return this.db.one('fn_delivery_collected', deliveryCollected(viewerId, orderId));
  }

  markSent(viewerId: string, orderId: string) {
    return this.db.one('fn_seller_mark_sent', sellerMarkSent(viewerId, orderId));
  }

  start(viewerId: string, orderId: string) {
    return this.db.one('fn_delivery_start', deliveryStart(viewerId, orderId));
  }

  addLocations(viewerId: string, orderId: string, points: LocationPoint[]) {
    return this.db.one('fn_add_delivery_locations', addDeliveryLocations(viewerId, orderId, JSON.stringify(points),
      DELIVERY_SETTINGS.maxPointAgeSeconds, DELIVERY_SETTINGS.maxAccuracyM));
  }

  location(viewerId: string, orderId: string) {
    return this.db.one('fn_get_delivery_location', getDeliveryLocation(viewerId, orderId));
  }

  handover(viewerId: string, orderId: string, codeHashHex: string) {
    return this.db.one('fn_delivery_handover', deliveryHandover(viewerId, orderId, codeHashHex, DELIVERY_SETTINGS.handoverTries));
  }

  failed(viewerId: string, orderId: string, reason: string) {
    return this.db.one('fn_delivery_failed', deliveryFailed(viewerId, orderId, reason));
  }

  unlockHandover(viewerId: string, orderId: string) {
    return this.db.one('fn_seller_unlock_handover', sellerUnlockHandover(viewerId, orderId));
  }

  mine(viewerId: string, openOnly: boolean) {
    return this.db.rows('fn_get_my_deliveries', getMyDeliveries(viewerId, openOnly));
  }

  async purgeLocations(): Promise<number> {
    return (await this.db.one('fn_maint_purge_delivery_locations', maintPurgeDeliveryLocations(DELIVERY_SETTINGS.keepLocationsDays))).deleted ?? 0;
  }
}
