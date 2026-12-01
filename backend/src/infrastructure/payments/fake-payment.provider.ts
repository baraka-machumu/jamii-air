// The fake payment provider (integration §8, tracker P2.2): local work, the tests, and UAT until
// Kidili's own gateway credentials arrive. Refused in production (app-config, SP-01). Its state is in
// Redis so the API and the worker see the same bills.
//
// What the fake does, so a tester can choose the outcome:
//   bill (G1)   ready at once; a bill whose amount ends in 999 is refused as "gateway unavailable".
//   push        a success for every number, except the test numbers ending in 0000-0003, so a
//               tester's own phone is always paid (a real number ending in 3 was held, 2026-11-24):
//                 …0000 → refused at once ("Invalid MSISDN format")
//                 …0001 → prompt sent, then a FAILED callback ("Insufficient balance")
//                 …0002 → prompt sent, no callback (the push times out)
//                 …0003 → prompt sent, then a SUCCESS callback for the wrong amount (held for an admin)
//                 any other → prompt sent, then a SUCCESS callback
//               after FAKE_PAYMENT_DELAY_MS.
//   card        a page on this API with Pay and Fail; card has no callback, so the API and worker
//               learn the result from queryStatus (G5), as with the real card host.
//   QR          the QR text carries the same page's address; Pay there sends a callback, as a scan would.
//   callback    POST /payments/callback accepts { fake: true, … } from this machine only.
import { randomBytes } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import { Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { AppConfig } from '../../config/app-config.js';
import { type CallbackFields, readCallback } from './callback-fields.js';
import {
  type BillIssued, type BillRequest, CallbackRefused, type CardRequest, type CardStarted, type OpenedCallback, type PaymentProvider,
  ProviderRefused, type ProviderAccepted, type ProviderStatus, ProviderUnavailable, type PushRequest,
} from './payment-provider.js';

const TTL_S = 3 * 24 * 3600;
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

export type CallbackSink = (opened: OpenedCallback, sourceIp: string) => Promise<unknown>;

interface FakeBill {
  reference: string;
  amount: string;
  merchant: string;
  paidRef?: string;
}

export class FakePaymentProvider implements PaymentProvider {
  readonly name = 'fake';
  private readonly logger = new Logger('Payments');
  private sink?: CallbackSink;
  private readonly apiBase: string;

  constructor(private readonly config: AppConfig, private readonly redis: Redis) {
    this.apiBase = config.payments.returnBaseUrl.replace(/\/pay\/return$/, '');
  }

  /** The API registers where the fake's callbacks go (the same path a real callback takes). */
  onCallback(sink: CallbackSink): void {
    this.sink = sink;
  }

  /** The tester's page for a bill: card (with the attempt) or a QR scan (without). */
  pageUrl(gatewayRef: string, attemptId?: string): string {
    return `${this.apiBase}/pay/fake/${encodeURIComponent(gatewayRef)}${attemptId ? `?a=${attemptId}` : ''}`;
  }

  async issueBill(bill: BillRequest): Promise<BillIssued> {
    const log = { call: 'G1', provider: 'fake', reference: bill.reference };
    if (bill.amountTzs % 1000 === 999) throw new ProviderUnavailable('fake: bills ending in 999 are refused', log);
    const gatewayRef = `FK${randomBytes(6).toString('hex').toUpperCase()}`;
    await this.save(gatewayRef, { reference: bill.reference, amount: String(bill.amountTzs), merchant: bill.merchantCode });
    return { gatewayRef, qrPayload: `KIDILI-FAKE-QR ${this.pageUrl(gatewayRef)}`, log: { ...log, gatewayRef } };
  }

  async startPush(push: PushRequest): Promise<ProviderAccepted> {
    const digit = fakeOutcome(push.msisdn);
    const log = { call: 'G3', provider: 'fake', reference: push.billReference, msisdn: `…${push.msisdn.slice(-3)}`, rule: digit };
    if (digit === '0') throw new ProviderRefused('Invalid MSISDN format', log);
    if (digit !== '2') {
      const outcome = digit === '1' ? 'FAILED' : 'SUCCESS';
      setTimeout(() => {
        this.settle(push.gatewayRef, outcome, digit === '3' ? push.amountTzs + 1 : push.amountTzs)
          .catch((error: unknown) => this.logger.warn({ err: error, reference: push.billReference }, 'fake callback failed'));
      }, this.config.payments.fakeDelayMs).unref();
    }
    return { providerRef: `FAKE-PUSH-${randomBytes(4).toString('hex')}`, message: 'Push request sent (fake)', log };
  }

  async startCard(card: CardRequest): Promise<CardStarted> {
    return { redirectUrl: this.pageUrl(card.gatewayRef, card.attemptId), log: { call: 'G4', provider: 'fake', gatewayRef: card.gatewayRef } };
  }

  async queryStatus(gatewayRef: string): Promise<ProviderStatus> {
    const bill = await this.load(gatewayRef);
    const log = { call: 'G5', provider: 'fake', gatewayRef, paid: Boolean(bill?.paidRef) };
    return { paid: Boolean(bill?.paidRef), paymentRef: bill?.paidRef ?? null, channel: bill?.paidRef ? 'FAKE' : null, amountTzs: null, message: null, log };
  }

  openCallback(body: unknown, _headers: IncomingHttpHeaders, sourceIp: string): OpenedCallback {
    if (!LOOPBACK.has(sourceIp)) throw new CallbackRefused(401, 'invalid_signature', `fake callback from ${sourceIp}`);
    if (typeof body !== 'object' || body === null || (body as { fake?: unknown }).fake !== true) {
      throw new CallbackRefused(422, 'validation_failed', 'not a fake callback');
    }
    const fields = readCallback(body as Record<string, unknown>);
    if (!fields.reference || !fields.billReference) throw new CallbackRefused(422, 'validation_failed', 'reference missing');
    return { fields, payload: payloadOf(fields) };
  }

  /**
   * The tester's page said Pay or Fail. Card: the result is only recorded, for queryStatus.
   * A QR scan: the "gateway" also calls back.
   */
  async pageResult(gatewayRef: string, paid: boolean, isCard: boolean): Promise<FakeBill | null> {
    const bill = await this.load(gatewayRef);
    if (!bill) return null;
    if (isCard) {
      if (paid && !bill.paidRef) await this.save(gatewayRef, { ...bill, paidRef: newRef() });
      return bill;
    }
    await this.settle(gatewayRef, paid ? 'SUCCESS' : 'FAILED', Number(bill.amount));
    return bill;
  }

  /** The "gateway" settles a bill and calls back. */
  private async settle(gatewayRef: string, outcome: 'SUCCESS' | 'FAILED', amount: number): Promise<void> {
    const bill = await this.load(gatewayRef);
    if (!bill) return;
    const reference = newRef();
    if (outcome === 'SUCCESS' && amount === Number(bill.amount)) await this.save(gatewayRef, { ...bill, paidRef: reference });
    const fields: CallbackFields = {
      reference, billReference: bill.reference, outcome, amountTzs: amount, merchantCode: bill.merchant, transactionRef: `FAKE-TX-${reference.slice(-6)}`,
      resultCode: outcome === 'SUCCESS' ? '0' : '51', resultMessage: outcome === 'SUCCESS' ? 'Success' : 'Insufficient balance',
      clientId: 'fake', timestamp: Math.floor(Date.now() / 1000), checksum: null,
    };
    await this.sink?.({ fields, payload: payloadOf(fields) }, 'fake');
  }

  private async save(gatewayRef: string, bill: FakeBill): Promise<void> {
    await this.redis.set(`fakepay:bill:${gatewayRef}`, JSON.stringify(bill), 'EX', TTL_S);
  }

  private async load(gatewayRef: string): Promise<FakeBill | null> {
    const raw = await this.redis.get(`fakepay:bill:${gatewayRef}`);
    return raw ? (JSON.parse(raw) as FakeBill) : null;
  }
}

/** The test outcome a number asks for: '0'…'3' for the test numbers (…0000-…0003), else 'paid'. */
export function fakeOutcome(msisdn: string): '0' | '1' | '2' | '3' | 'paid' {
  const m = /000([0-3])$/.exec(msisdn);
  return m ? (m[1] as '0' | '1' | '2' | '3') : 'paid';
}

function newRef(): string {
  return `FAKE-${Date.now().toString(36).toUpperCase()}-${randomBytes(3).toString('hex').toUpperCase()}`;
}

/** What payment_results keeps of a callback: the read fields only (no phone numbers or names, SP-11). */
export function payloadOf(f: CallbackFields): Record<string, unknown> {
  return {
    reference: f.reference, billReference: f.billReference, outcome: f.outcome, amount: f.amountTzs, merchantCode: f.merchantCode,
    transactionRef: f.transactionRef, resultCode: f.resultCode, resultMessage: f.resultMessage, timestamp: f.timestamp,
  };
}
