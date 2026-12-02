import { Injectable } from '@nestjs/common';
import { applyPaymentResult } from '../../generated/prisma/sql/applyPaymentResult.js';
import { expirePaymentAttempt } from '../../generated/prisma/sql/expirePaymentAttempt.js';
import { expireUnpaidOrder } from '../../generated/prisma/sql/expireUnpaidOrder.js';
import { getAttemptContext } from '../../generated/prisma/sql/getAttemptContext.js';
import { getBillToIssue } from '../../generated/prisma/sql/getBillToIssue.js';
import { getPayments } from '../../generated/prisma/sql/getPayments.js';
import { getPaymentSettings } from '../../generated/prisma/sql/getPaymentSettings.js';
import { getPaymentAttempt } from '../../generated/prisma/sql/getPaymentAttempt.js';
import { listPaymentWork } from '../../generated/prisma/sql/listPaymentWork.js';
import { recordAttemptFailed } from '../../generated/prisma/sql/recordAttemptFailed.js';
import { recordAttemptSent } from '../../generated/prisma/sql/recordAttemptSent.js';
import { recordBillFailed } from '../../generated/prisma/sql/recordBillFailed.js';
import { recordBillIssued } from '../../generated/prisma/sql/recordBillIssued.js';
import { retryBill } from '../../generated/prisma/sql/retryBill.js';
import { startPaymentAttempt } from '../../generated/prisma/sql/startPaymentAttempt.js';
import type { Cursor } from '../../common/pagination/cursor.js';
import { ProcedureRunner } from './procedure-runner.js';

export type PaymentAttemptRow = getPaymentAttempt.Result;
export type PaymentListRow = getPayments.Result;
export type PaymentSettingsRow = getPaymentSettings.Result;
export type AttemptContextRow = getAttemptContext.Result;
export type BillToIssueRow = getBillToIssue.Result;
export type PaymentResultRow = applyPaymentResult.Result;
export type PaymentWorkRow = listPaymentWork.Result;

/** Settings the procedures take as parameters (design §5.3–§5.5; SP-07). */
export const PAYMENT_SETTINGS = {
  maxPushesPerOrder: 5,
  waitSeconds: 15,
  cardExpiresSeconds: 30 * 60,
} as const;

export interface ResultInput {
  source: 'CALLBACK' | 'STATUS_QUERY';
  reference: string;
  billReference: string;
  outcome: 'SUCCESS' | 'FAILED' | 'PENDING';
  amountTzs: number | null;
  merchantCode: string | null;
  transactionRef: string | null;
  resultCode: string | null;
  resultMessage: string | null;
  sourceIp: string | null;
  payload: Record<string, unknown>;
  attemptId: string | null;
}

/** The handover code made for an order when it is paid (design §9.4; SP-16). */
export interface HandoverSecret {
  hashHex: string;
  sealHex: string;
}

/** Bills, attempts and results (Schema §30; design §5, §6; integration §4). */
@Injectable()
export class PaymentsProcedures {
  constructor(private readonly db: ProcedureRunner) {}

  billToIssue(billId: string) {
    return this.db.one('fn_get_bill_to_issue', getBillToIssue(billId));
  }

  billIssued(billId: string, gatewayRef: string, qrPayload: string | null, log: object) {
    return this.db.one('fn_record_bill_issued', recordBillIssued(billId, gatewayRef, qrPayload, JSON.stringify(log)));
  }

  billFailed(billId: string, error: string, giveUp: boolean, log: object) {
    return this.db.one('fn_record_bill_failed', recordBillFailed(billId, error.slice(0, 300), giveUp, JSON.stringify(log)));
  }

  retryBill(viewerId: string, orderId: string) {
    return this.db.one('fn_retry_bill', retryBill(viewerId, orderId));
  }

  start(viewerId: string, orderId: string, channel: string, msisdn: string | null, key: string | null, requestHash: string | null) {
    return this.db.one('fn_start_payment_attempt', startPaymentAttempt(viewerId, orderId, channel, msisdn, key, requestHash,
      PAYMENT_SETTINGS.maxPushesPerOrder, PAYMENT_SETTINGS.waitSeconds));
  }

  sent(attemptId: string, providerRef: string | null, message: string | null, log: object, expiresSeconds: number) {
    return this.db.one('fn_record_attempt_sent', recordAttemptSent(attemptId, providerRef, message?.slice(0, 300) ?? null,
      JSON.stringify(log), expiresSeconds));
  }

  failed(attemptId: string, message: string, log: object) {
    return this.db.one('fn_record_attempt_failed', recordAttemptFailed(attemptId, message.slice(0, 300), JSON.stringify(log)));
  }

  expireAttempt(attemptId: string) {
    return this.db.one('fn_expire_payment_attempt', expirePaymentAttempt(attemptId));
  }

  expireOrder(orderId: string) {
    return this.db.one('fn_expire_unpaid_order', expireUnpaidOrder(orderId));
  }

  apply(r: ResultInput, handover: HandoverSecret) {
    return this.db.one('fn_apply_payment_result', applyPaymentResult(r.source, r.reference, r.billReference, r.outcome, r.amountTzs,
      r.merchantCode, r.transactionRef, r.resultCode, r.resultMessage, r.sourceIp, JSON.stringify(r.payload), r.attemptId,
      handover.hashHex, handover.sealHex));
  }

  attempt(viewerId: string, attemptId: string) {
    return this.db.one('fn_get_payment_attempt', getPaymentAttempt(viewerId, attemptId));
  }

  /** Payment history: the buyer's own, or the money a shop received. */
  list(viewerId: string, role: 'BUYER' | 'SELLER', statuses: string[] | null, orderId: string | null, cursor: Cursor | undefined, limit: number) {
    return this.db.rows('fn_get_payments', getPayments(viewerId, role, statuses ? JSON.stringify(statuses) : null, orderId,
      cursor?.time ?? null, cursor?.id ?? null, limit));
  }

  /** For the API and worker only (no viewer): what calling the gateway about an attempt needs. */
  context(attemptId: string) {
    return this.db.one('fn_get_attempt_context', getAttemptContext(attemptId));
  }

  work(kind: 'BILLS' | 'ATTEMPTS' | 'ORDERS' | 'RECENT', limit: number) {
    return this.db.rows('fn_list_payment_work', listPaymentWork(kind, limit));
  }

  /** Schema §33: the portal's payment settings (one row). */
  paymentSettings() {
    return this.db.one('fn_get_payment_settings', getPaymentSettings());
  }
}
