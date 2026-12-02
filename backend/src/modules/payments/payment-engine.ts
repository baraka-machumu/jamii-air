// Drives the payment provider around the procedures (design §5–§7; integration §4; security doc
// SP-04…07, SP-17, SP-20). Shared by the API (checkout, pay, callback, check) and the worker (the
// sweeps of design §7.4). The rule everywhere: the procedure writes first (an attempt exists before
// the gateway is called), the gateway is called outside any transaction, its answer is recorded by
// another procedure, and the live events and pushes go out after that commits.
import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { ApiError } from '../../common/errors/api-error.js';
import { AppConfig } from '../../config/app-config.js';
import {
  PAYMENT_SETTINGS, type PaymentAttemptRow, PaymentsProcedures, type ResultInput,
} from '../../infrastructure/db-procedures/payments.procedures.js';
import { maskMsisdn } from '../../infrastructure/payments/callback-fields.js';
import { FakePaymentProvider } from '../../infrastructure/payments/fake-payment.provider.js';
import {
  isPushChannel, type OpenedCallback, PAYMENT_PROVIDER, type PaymentProvider, ProviderRefused, ProviderUnavailable,
} from '../../infrastructure/payments/payment-provider.js';
import { PaymentSettings } from '../../infrastructure/payments/payment-settings.js';
import { REDIS } from '../../infrastructure/queue/queue.module.js';
import { HandoverCodes } from '../orders/handover-codes.js';
import { OrderNotifier } from '../orders/order-notifier.js';

/** SP-07: per phone number and per buyer, an hour. The per-order limit is the procedure's. */
const PUSHES_PER_NUMBER_HOUR = 10;
const STARTS_PER_BUYER_HOUR = 20;
const HOUR_S = 3600;
/** bill.issue backoff: 10 s, 20 s, 40 s … up to 5 minutes (design §7.4). */
const BILL_BACKOFF_S = (tries: number) => Math.min(10 * 2 ** Math.max(tries - 1, 0), 300);
/** A refused bill (the gateway said no) is not worth more than a few tries. */
const BILL_REFUSED_TRIES = 3;
export const BUSY_MESSAGE = 'Payments are busy. Try again shortly.';
/** The gateway did not answer, but the prompt may be on the phone: wait for it, as for any other push. */
export const NO_ANSWER_MESSAGE = 'The network is slow. If a PIN prompt comes, you can still approve it.';

/** Attempts money may still arrive for: worth asking the gateway about when the buyer says they paid. */
const CHECKABLE: ReadonlySet<string> = new Set(['SENT', 'PENDING_CONFIRMATION', 'EXPIRED', 'SUPERSEDED']);

export interface PaymentView extends PaymentAttemptRow {
  redirectUrl?: string | null;
}

@Injectable()
export class PaymentEngine implements OnModuleInit {
  private readonly logger = new Logger('Payments');

  constructor(
    private readonly config: AppConfig,
    private readonly procedures: PaymentsProcedures,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    private readonly codes: HandoverCodes,
    private readonly notifier: OrderNotifier,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly settings: PaymentSettings,
  ) {}

  onModuleInit(): void {
    // The fake "gateway" calls back through the same path a real callback takes.
    if (this.provider instanceof FakePaymentProvider) this.provider.onCallback((opened, ip) => this.applyCallback(opened, ip));
  }

  get providerName(): 'fake' | 'jamii' | 'off' {
    return this.provider.name;
  }

  /** PAYMENTS_PROVIDER=off: nothing can be paid, so nothing is checked out. */
  assertOn(): void {
    if (this.provider.name === 'off') throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Paying in Shops is not open yet.');
  }

  /** Do we ask the gateway (G7, G5) about this channel? Card always (it has no callback); the others once Q-G4 is confirmed. */
  canQuery(channel: string | null | undefined): boolean {
    if (this.provider.name === 'fake') return true;
    if (this.provider.name === 'off') return false;
    return channel === 'CARD' || this.config.payments.statusQueryAllChannels;
  }

  // ── Bills (G1) ──

  /** Asks the gateway for a PENDING bill; records the answer. Never throws: a failure is retried by the worker. */
  async issueBill(billId: string): Promise<void> {
    const b = await this.procedures.billToIssue(billId);
    if (b.status !== 'PENDING' || b.order_status !== 'AWAITING_PAYMENT') return;
    try {
      const issued = await this.provider.issueBill({
        reference: b.reference!, amountTzs: b.amount_tzs!, merchantCode: b.merchant_code!, buyerName: b.buyer_name ?? 'Kidili buyer',
        orderNumber: b.order_number!, expiresAt: b.expires_at!,
      });
      const r = await this.procedures.billIssued(billId, issued.gatewayRef, issued.qrPayload, issued.log);
      await this.redis.del(billWaitKey(billId));
      this.notifier.order({ orderId: r.order_id, status: r.order_status, seq: r.seq, to: [r.buyer_id] });
    } catch (error) {
      if (!(error instanceof ProviderRefused) && !(error instanceof ProviderUnavailable)) throw error;
      const tries = (b.tries ?? 0) + 1;
      const giveUp = b.expires_at! <= new Date() || (error instanceof ProviderRefused && tries >= BILL_REFUSED_TRIES);
      const message = error instanceof ProviderRefused ? error.gatewayMessage : `unavailable: ${error.reason}`;
      const r = await this.procedures.billFailed(billId, message, giveUp, error.log);
      await this.redis.set(billWaitKey(billId), '1', 'EX', BILL_BACKOFF_S(tries));
      this.logger.warn({ billId, tries, giveUp, reason: message }, 'bill not issued');
      if (giveUp) this.notifier.order({ orderId: r.order_id, seq: r.seq, to: [r.buyer_id] });
    }
  }

  /** The buyer asked again (POST /orders/:id/bill/retry): a FAILED bill goes back to PENDING and is asked for at once. */
  async retryBill(viewerId: string, orderId: string): Promise<void> {
    const r = await this.procedures.retryBill(viewerId, orderId);
    if (r.bill_status === 'PENDING') {
      await this.redis.del(billWaitKey(r.bill_id!));
      await this.issueBill(r.bill_id!);
    }
  }

  // ── Starting a payment (G2 / G3 / G4; QR) ──

  async start(viewerId: string, orderId: string, channel: string, msisdn: string | null, key: string | null, requestHash: string | null): Promise<PaymentView> {
    if (!(this.config.payments.channels as string[]).includes(channel)) throw new ApiError(400, 'PAYMENT_CHANNEL_INVALID');
    await this.underLimit(`pay:buyer:${viewerId}`, STARTS_PER_BUYER_HOUR);
    if (msisdn && isPushChannel(channel)) await this.underLimit(`pay:msisdn:${msisdn}`, PUSHES_PER_NUMBER_HOUR);

    const a = await this.procedures.start(viewerId, orderId, channel, msisdn, key, requestHash);
    const attemptId = a.attempt_id!;
    if (a.replayed || a.status !== 'CREATED') {
      // A repeat (Idempotency-Key), or QR, which the procedure opens at once.
      if (!a.replayed) this.notifier.payment(viewerId, { attemptId, orderId, status: a.status });
      return this.procedures.attempt(viewerId, attemptId);
    }
    await this.count(`pay:buyer:${viewerId}`);
    if (msisdn && isPushChannel(channel)) await this.count(`pay:msisdn:${msisdn}`);

    // Paid already (Q-G7)? When the gateway can tell us, settle instead of prompting again.
    if (this.config.payments.statusQueryAllChannels && this.canQuery(channel) && a.gateway_ref) {
      const settled = await this.settleIfPaid(attemptId, a.gateway_ref, a.bill_reference!).catch(() => false);
      if (settled) return this.procedures.attempt(viewerId, attemptId);
    }

    let redirectUrl: string | null = null;
    try {
      if (channel === 'CARD') {
        const card = await this.provider.startCard({ attemptId, gatewayRef: a.gateway_ref!, returnUrl: `${this.config.payments.returnBaseUrl}?a=${attemptId}` });
        redirectUrl = card.redirectUrl;
        await this.recordSent(attemptId, null, null, card.log, PAYMENT_SETTINGS.cardExpiresSeconds);
      } else if (isPushChannel(channel)) {
        const push = await this.provider.startPush({
          attemptId, channel, msisdn: a.msisdn!, amountTzs: a.amount_tzs!, billReference: a.bill_reference!, gatewayRef: a.gateway_ref!,
          merchantCode: a.merchant_code!,
        });
        await this.recordSent(attemptId, push.providerRef, push.message, push.log, this.settings.pushWaitSeconds());
      }
    } catch (error) {
      if (error instanceof ProviderRefused) await this.recordFailed(attemptId, error.gatewayMessage, error.log);
      else if (error instanceof ProviderUnavailable && error.mayHaveActed && isPushChannel(channel)) {
        // Unknown, not failed: failing it would offer a second prompt while the first may still be approved.
        await this.recordSent(attemptId, null, NO_ANSWER_MESSAGE, error.log, this.settings.pushWaitSeconds());
      } else if (error instanceof ProviderUnavailable) await this.recordFailed(attemptId, BUSY_MESSAGE, error.log);
      else throw error;
    }
    this.logger.log({ attemptId, channel, msisdn: maskMsisdn(a.msisdn) }, 'payment started');
    return { ...(await this.procedures.attempt(viewerId, attemptId)), redirectUrl };
  }

  private async recordSent(attemptId: string, providerRef: string | null, message: string | null, log: object, expires: number): Promise<void> {
    const r = await this.procedures.sent(attemptId, providerRef, message, log, expires);
    this.notifier.payment(r.buyer_id, { attemptId, orderId: r.order_id, status: r.status, message, seq: r.seq });
  }

  private async recordFailed(attemptId: string, message: string, log: object): Promise<void> {
    const r = await this.procedures.failed(attemptId, message, log);
    this.notifier.payment(r.buyer_id, { attemptId, orderId: r.order_id, status: r.status, message, seq: r.seq });
  }

  // ── Results: callback (G6) and status answers (G5) ──

  /** A callback the provider opened and checked: recorded and applied once (SP-04, SP-05). */
  async applyCallback(opened: OpenedCallback, sourceIp: string) {
    const f = opened.fields;
    return this.apply({
      source: 'CALLBACK', reference: f.reference!, billReference: f.billReference!, outcome: f.outcome, amountTzs: f.amountTzs,
      merchantCode: f.merchantCode, transactionRef: f.transactionRef, resultCode: f.resultCode, resultMessage: f.resultMessage,
      sourceIp, payload: opened.payload, attemptId: null,
    });
  }

  private async apply(input: ResultInput) {
    const r = await this.procedures.apply(input, this.codes.make());
    if (r.result === 'processed' && r.order_id) {
      this.notifier.order({ orderId: r.order_id, status: r.order_status, flags: r.flags, seq: r.seq, to: [r.buyer_id, r.seller_id] });
      this.notifier.payment(r.buyer_id, { attemptId: r.attempt_id, orderId: r.order_id, status: r.attempt_status, seq: r.seq });
      await this.notifier.push(r.notification_ids ?? []);
    }
    this.logger.log({ source: input.source, billReference: input.billReference, outcome: input.outcome, result: r.result, processing: r.processing,
      attemptStatus: r.attempt_status }, 'payment result');
    return r;
  }

  /** G5 for an attempt; a paid answer is applied. True when the order is now settled by it. */
  private async settleIfPaid(attemptId: string, gatewayRef: string, billReference: string): Promise<boolean> {
    const status = await this.provider.queryStatus(gatewayRef);
    if (!status.paid) return false;
    const r = await this.apply({
      source: 'STATUS_QUERY', reference: status.paymentRef ?? `G5-${gatewayRef}`, billReference, outcome: 'SUCCESS', amountTzs: status.amountTzs,
      merchantCode: null, transactionRef: status.paymentRef, resultCode: '0', resultMessage: status.message, sourceIp: null,
      payload: { paid: true, channel: status.channel, paymentRef: status.paymentRef }, attemptId,
    });
    return r.order_status !== null && r.order_status !== 'AWAITING_PAYMENT';
  }

  read(viewerId: string, attemptId: string): Promise<PaymentView> {
    return this.procedures.attempt(viewerId, attemptId);
  }

  /**
   * POST /payments/:id/check (the app came back from the card page, or the buyer tapped "I've paid"):
   * the API asks the gateway, never trusting the return itself (SP-17).
   */
  async check(viewerId: string, attemptId: string): Promise<PaymentView> {
    const a = await this.procedures.attempt(viewerId, attemptId);
    if (CHECKABLE.has(a.status ?? '') && a.order_status === 'AWAITING_PAYMENT' && this.canQuery(a.channel)) {
      const ctx = await this.procedures.context(attemptId);
      if (ctx.gateway_ref) {
        try {
          await this.settleIfPaid(attemptId, ctx.gateway_ref, ctx.bill_reference!);
        } catch (error) {
          if (!(error instanceof ProviderRefused) && !(error instanceof ProviderUnavailable)) throw error;
          this.logger.warn({ attemptId, reason: error.message }, 'status check failed');
        }
      }
      return this.procedures.attempt(viewerId, attemptId);
    }
    return a;
  }

  // ── The worker's sweeps (design §7.4) ──

  /** bill.issue: PENDING bills whose backoff has passed. */
  async sweepBills(limit = 50): Promise<number> {
    let n = 0;
    for (const w of await this.procedures.work('BILLS', limit)) {
      if (await this.redis.exists(billWaitKey(w.id!))) continue;
      await this.issueBill(w.id!);
      n += 1;
    }
    return n;
  }

  /** payment.timeout and payment.card-poll: open attempts past their time, and every open card attempt. */
  async sweepAttempts(limit = 100): Promise<number> {
    let n = 0;
    for (const w of await this.procedures.work('ATTEMPTS', limit)) {
      const attemptId = w.id!;
      try {
        if (w.gateway_ref && this.canQuery(w.channel)) {
          const ctx = await this.procedures.context(attemptId);
          if (await this.settleIfPaid(attemptId, w.gateway_ref, ctx.bill_reference!)) {
            n += 1;
            continue;
          }
        }
      } catch (error) {
        if (!(error instanceof ProviderRefused) && !(error instanceof ProviderUnavailable)) throw error;
        this.logger.warn({ attemptId, reason: error.message }, 'status query failed; the attempt times out as usual');
      }
      if (w.due_at && w.due_at <= new Date()) {
        const r = await this.procedures.expireAttempt(attemptId);
        if (r.changed) this.notifier.payment(r.buyer_id, { attemptId, orderId: r.order_id, status: r.status, seq: r.seq });
        n += 1;
      }
    }
    return n;
  }

  /** order.payment-deadline: one last G5, then cancel and release the stock. */
  async sweepOrders(limit = 100): Promise<number> {
    let n = 0;
    for (const w of await this.procedures.work('ORDERS', limit)) {
      if (w.gateway_ref && this.canQuery(w.channel)) {
        try {
          const status = await this.provider.queryStatus(w.gateway_ref);
          if (status.paid) {
            await this.apply({
              source: 'STATUS_QUERY', reference: status.paymentRef ?? `G5-${w.gateway_ref}`, billReference: w.gateway_ref, outcome: 'SUCCESS',
              amountTzs: status.amountTzs, merchantCode: null, transactionRef: status.paymentRef, resultCode: '0', resultMessage: status.message, sourceIp: null,
              payload: { paid: true, channel: status.channel, paymentRef: status.paymentRef }, attemptId: null,
            });
            n += 1;
            continue;
          }
        } catch (error) {
          if (!(error instanceof ProviderRefused) && !(error instanceof ProviderUnavailable)) throw error;
        }
      }
      const r = await this.procedures.expireOrder(w.id!);
      if (r.cancelled) this.notifier.order({ orderId: r.order_id, status: 'CANCELLED', seq: r.seq, to: [r.buyer_id, r.seller_id] });
      n += 1;
    }
    return n;
  }

  /**
   * payments.reconcile (hourly): bills issued in the last 48 hours and not paid — ask the gateway, in
   * case a payment came without a callback (Q-G5). Bills a card page was opened for always (card has no
   * callback); the others only once G5 answers for every channel (Q-G4).
   * A paid answer goes through the same procedure, so a late payment is settled or flagged as usual.
   */
  async reconcile(limit = 200): Promise<number> {
    let found = 0;
    for (const w of await this.procedures.work('RECENT', limit)) {
      if (!this.canQuery(w.channel)) continue;
      try {
        const status = await this.provider.queryStatus(w.gateway_ref!);
        if (!status.paid) continue;
        const r = await this.apply({
          source: 'STATUS_QUERY', reference: status.paymentRef ?? `G5-${w.gateway_ref}`, billReference: w.gateway_ref!, outcome: 'SUCCESS',
          amountTzs: status.amountTzs, merchantCode: null, transactionRef: status.paymentRef, resultCode: '0', resultMessage: status.message, sourceIp: null,
          payload: { paid: true, channel: status.channel, paymentRef: status.paymentRef, reconcile: true }, attemptId: null,
        });
        if (r.result === 'processed') {
          found += 1;
          this.logger.warn({ billId: w.id, orderId: w.order_id }, 'reconcile found a payment no callback reported');
        }
      } catch (error) {
        if (!(error instanceof ProviderRefused) && !(error instanceof ProviderUnavailable)) throw error;
        this.logger.warn({ billId: w.id, reason: error.message }, 'reconcile query failed');
      }
    }
    return found;
  }

  // ── SP-07 counters ──

  private async underLimit(key: string, max: number): Promise<void> {
    if (Number(await this.redis.get(key)) >= max) throw new ApiError(429, 'TOO_MANY_PAYMENT_REQUESTS');
  }

  private async count(key: string): Promise<void> {
    const n = await this.redis.incr(key);
    if (n === 1) await this.redis.expire(key, HOUR_S);
  }
}

const billWaitKey = (billId: string) => `pay:bill:${billId}:wait`;
