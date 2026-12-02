import { Injectable } from '@nestjs/common';
import { cancelUnpaidOrder } from '../../generated/prisma/sql/cancelUnpaidOrder.js';
import { clearCartShop } from '../../generated/prisma/sql/clearCartShop.js';
import { confirmReceived } from '../../generated/prisma/sql/confirmReceived.js';
import { getCart } from '../../generated/prisma/sql/getCart.js';
import { getHandoverCode } from '../../generated/prisma/sql/getHandoverCode.js';
import { getOrder } from '../../generated/prisma/sql/getOrder.js';
import { getOrderEvents } from '../../generated/prisma/sql/getOrderEvents.js';
import { getOrders } from '../../generated/prisma/sql/getOrders.js';
import { getShopSummary } from '../../generated/prisma/sql/getShopSummary.js';
import { maintAutoCompleteOrders } from '../../generated/prisma/sql/maintAutoCompleteOrders.js';
import { placeOrder } from '../../generated/prisma/sql/placeOrder.js';
import { raiseOrderProblem } from '../../generated/prisma/sql/raiseOrderProblem.js';
import { sellerCancelPaidOrder } from '../../generated/prisma/sql/sellerCancelPaidOrder.js';
import { sellerMarkReady } from '../../generated/prisma/sql/sellerMarkReady.js';
import { setCartItem } from '../../generated/prisma/sql/setCartItem.js';
import type { Cursor } from '../../common/pagination/cursor.js';
import { ProcedureRunner } from './procedure-runner.js';

export type CartGroupRow = getCart.Result;
export type OrderRow = getOrder.Result;
export type OrderListRow = getOrders.Result;
export type OrderEventRow = getOrderEvents.Result;

/** Settings the procedures take as parameters (design §4.1, §5.4; P-6, P-7). */
export const ORDER_SETTINGS = {
  maxCartLines: 50,
  paymentMinutes: 30,
  autoCompleteDays: 3,
} as const;

export interface CheckoutInput {
  sellerId: string;
  fulfilment: 'DELIVERY' | 'PICKUP';
  address: Record<string, unknown> | null;
  phone: string;
  note: string | null;
}

/** Cart, checkout and the order's life (Schema §30; design §4–§6, §10). */
@Injectable()
export class OrdersProcedures {
  constructor(private readonly db: ProcedureRunner) {}

  cart(viewerId: string) {
    return this.db.rows('fn_get_cart', getCart(viewerId));
  }

  setCartItem(viewerId: string, optionId: string, quantity: number) {
    return this.db.one('fn_set_cart_item', setCartItem(viewerId, optionId, quantity, ORDER_SETTINGS.maxCartLines));
  }

  async clearCartShop(viewerId: string, sellerId: string): Promise<number> {
    return (await this.db.one('fn_clear_cart_shop', clearCartShop(viewerId, sellerId))).removed ?? 0;
  }

  async place(viewerId: string, c: CheckoutInput, key: string | null, requestHash: string | null) {
    const r = await this.db.one('fn_place_order', placeOrder(viewerId, c.sellerId, c.fulfilment, c.address ? JSON.stringify(c.address) : null,
      c.phone, c.note, key, requestHash, ORDER_SETTINGS.paymentMinutes));
    return { orderId: r.order_id!, number: r.number!, billId: r.bill_id!, replayed: r.replayed ?? false };
  }

  get(viewerId: string, orderId: string) {
    return this.db.one('fn_get_order', getOrder(viewerId, orderId));
  }

  /** `from` / `to`: only orders placed in [from, to). */
  list(viewerId: string, role: 'BUYER' | 'SELLER', statuses: string[] | null, cursor: Cursor | undefined, limit: number,
    from: Date | null = null, to: Date | null = null) {
    return this.db.rows('fn_get_orders', getOrders(viewerId, role, statuses ? JSON.stringify(statuses) : null,
      cursor?.time ?? null, cursor?.id ?? null, limit, from, to));
  }

  /** The shop's totals per Tanzanian day, `from` to `to` (YYYY-MM-DD, both included). */
  sales(viewerId: string, from: string, to: string) {
    return this.db.rows('fn_get_shop_summary', getShopSummary(viewerId, from, to));
  }

  events(viewerId: string, orderId: string, after: number, limit: number) {
    return this.db.rows('fn_get_order_events', getOrderEvents(viewerId, orderId, after, limit));
  }

  cancelUnpaid(viewerId: string, orderId: string) {
    return this.db.one('fn_cancel_unpaid_order', cancelUnpaidOrder(viewerId, orderId));
  }

  markReady(viewerId: string, orderId: string) {
    return this.db.one('fn_seller_mark_ready', sellerMarkReady(viewerId, orderId));
  }

  sellerCancel(viewerId: string, orderId: string, reason: string) {
    return this.db.one('fn_seller_cancel_paid_order', sellerCancelPaidOrder(viewerId, orderId, reason));
  }

  confirmReceived(viewerId: string, orderId: string) {
    return this.db.one('fn_confirm_received', confirmReceived(viewerId, orderId));
  }

  raiseProblem(viewerId: string, orderId: string, details: string) {
    return this.db.one('fn_raise_order_problem', raiseOrderProblem(viewerId, orderId, details));
  }

  /** The sealed handover code (hex) for the buyer, or null; `locked` after five wrong tries. */
  async handoverCode(viewerId: string, orderId: string) {
    const r = await this.db.one('fn_get_handover_code', getHandoverCode(viewerId, orderId));
    return { sealed: r.sealed ? Buffer.from(r.sealed, 'hex') : null, locked: r.locked ?? false };
  }

  autoComplete(batch: number) {
    return this.db.rows('fn_maint_auto_complete_orders', maintAutoCompleteOrders(ORDER_SETTINGS.autoCompleteDays, batch));
  }
}
