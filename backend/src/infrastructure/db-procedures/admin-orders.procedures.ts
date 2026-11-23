import { Injectable } from '@nestjs/common';
import { adminDecideOrderProblem } from '../../generated/prisma/sql/adminDecideOrderProblem.js';
import { adminGetOrder } from '../../generated/prisma/sql/adminGetOrder.js';
import { adminGetOrderLocations } from '../../generated/prisma/sql/adminGetOrderLocations.js';
import { adminListOrders } from '../../generated/prisma/sql/adminListOrders.js';
import { adminListPaymentResults } from '../../generated/prisma/sql/adminListPaymentResults.js';
import { adminListPayments } from '../../generated/prisma/sql/adminListPayments.js';
import { adminRecordRefund } from '../../generated/prisma/sql/adminRecordRefund.js';
import { adminResolvePayment } from '../../generated/prisma/sql/adminResolvePayment.js';
import { adminUnlockHandover } from '../../generated/prisma/sql/adminUnlockHandover.js';
import type { Cursor } from '../../common/pagination/cursor.js';
import { ProcedureRunner } from './procedure-runner.js';
import type { HandoverSecret } from './payments.procedures.js';

export type AdminOrderListRow = adminListOrders.Result;
export type AdminOrderRow = adminGetOrder.Result;
export type AdminPaymentRow = adminListPayments.Result;
export type AdminPaymentResultRow = adminListPaymentResults.Result;

/** The portal's Shops → Orders and Payments (design §14; security doc SP-19). Every action is audited by its procedure. */
@Injectable()
export class AdminOrdersProcedures {
  constructor(private readonly db: ProcedureRunner) {}

  list(adminId: string, f: { status: string | null; flag: string | null; query: string | null }, cursor: Cursor | undefined, limit: number) {
    return this.db.rows('fn_admin_list_orders', adminListOrders(adminId, f.status, f.flag, f.query, cursor?.time ?? null, cursor?.id ?? null, limit));
  }

  get(adminId: string, orderId: string) {
    return this.db.one('fn_admin_get_order', adminGetOrder(adminId, orderId));
  }

  locations(adminId: string, orderId: string) {
    return this.db.rows('fn_admin_get_order_locations', adminGetOrderLocations(adminId, orderId));
  }

  payments(adminId: string, f: { status: string | null; flag: string | null }, cursor: Cursor | undefined, limit: number) {
    return this.db.rows('fn_admin_list_payments', adminListPayments(adminId, f.status, f.flag, cursor?.time ?? null, cursor?.id ?? null, limit));
  }

  results(adminId: string, processing: string | null, cursor: Cursor | undefined, limit: number) {
    return this.db.rows('fn_admin_list_payment_results', adminListPaymentResults(adminId, processing, cursor?.time ?? null, cursor?.id ?? null, limit));
  }

  resolvePayment(adminId: string, attemptId: string, succeeded: boolean, note: string, handover: HandoverSecret) {
    return this.db.one('fn_admin_resolve_payment', adminResolvePayment(adminId, attemptId, succeeded, note, handover.hashHex, handover.sealHex));
  }

  decideProblem(adminId: string, orderId: string, refunded: boolean, note: string) {
    return this.db.one('fn_admin_decide_order_problem', adminDecideOrderProblem(adminId, orderId, refunded, note));
  }

  recordRefund(adminId: string, orderId: string, note: string) {
    return this.db.one('fn_admin_record_refund', adminRecordRefund(adminId, orderId, note));
  }

  unlockHandover(adminId: string, orderId: string, note: string) {
    return this.db.one('fn_admin_unlock_handover', adminUnlockHandover(adminId, orderId, note));
  }
}
