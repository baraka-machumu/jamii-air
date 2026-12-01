// The payment provider (design §8.2, integration §8): the fake for local work, tests and UAT until
// Kidili's own gateway credentials arrive; the Jamii billing gateway for real. Both are behind
// this interface, so nothing above it knows which one runs.
import type { IncomingHttpHeaders } from 'node:http';
import type { PaymentChannelCode } from '../../config/app-config.js';
import type { CallbackFields } from './callback-fields.js';

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

/** What a call sent and got back, masked (SP-11): kept on the bill or attempt for the portal. */
export type CallLog = Record<string, unknown>;

export interface BillRequest {
  reference: string;
  amountTzs: number;
  merchantCode: string;
  buyerName: string;
  orderNumber: number;
  /** The order's payment deadline; the gateway's bill lives 10 minutes longer (design §5.4). */
  expiresAt: Date;
}

export interface BillIssued {
  gatewayRef: string;
  qrPayload: string | null;
  log: CallLog;
}

export interface PushRequest {
  attemptId: string;
  channel: Exclude<PaymentChannelCode, 'CARD' | 'QR'>;
  msisdn: string;
  amountTzs: number;
  billReference: string;
  gatewayRef: string;
  merchantCode: string;
}

export interface ProviderAccepted {
  providerRef: string | null;
  message: string | null;
  log: CallLog;
}

export interface CardRequest {
  attemptId: string;
  gatewayRef: string;
  returnUrl: string;
}

export interface CardStarted {
  redirectUrl: string;
  log: CallLog;
}

/** G7 / G5: a read of the bill; never changes it. */
export interface ProviderStatus {
  paid: boolean;
  /** The gateway's payment reference: the idempotency key when a paid answer is applied (SP-04). */
  paymentRef: string | null;
  channel: string | null;
  /** G7: what the gateway's bill asks for; must be ours (SP-05). Null when it does not say. */
  amountTzs: number | null;
  message: string | null;
  log: CallLog;
}

/** An opened, checked callback. */
export interface OpenedCallback {
  fields: CallbackFields;
  /** What is stored on payment_results: the read fields, no phone numbers or names (SP-11). */
  payload: Record<string, unknown>;
}

export interface PaymentProvider {
  readonly name: 'fake' | 'jamii' | 'off';
  issueBill(bill: BillRequest): Promise<BillIssued>;
  startPush(push: PushRequest): Promise<ProviderAccepted>;
  startCard(card: CardRequest): Promise<CardStarted>;
  queryStatus(gatewayRef: string): Promise<ProviderStatus>;
  /** Opens and checks an inbound callback; throws CallbackRefused. Does no outbound call (SP-20). */
  openCallback(body: unknown, headers: IncomingHttpHeaders, sourceIp: string): OpenedCallback;
}

/** The gateway answered and said no; `message` is the gateway's, safe to show the buyer. */
export class ProviderRefused extends Error {
  constructor(readonly gatewayMessage: string, readonly log: CallLog) {
    super(`gateway refused: ${gatewayMessage}`);
    this.name = 'ProviderRefused';
  }
}

/**
 * No usable answer: network, timeout, 5xx, not JSON, or the circuit breaker is open (SP-20).
 * `mayHaveActed`: the request may have reached the gateway (a timeout, a cut connection, a 5xx), so a
 * push may be on the buyer's phone although we got no answer. It must not be treated as "not sent":
 * offering another prompt at once is how a buyer pays twice.
 */
export class ProviderUnavailable extends Error {
  constructor(readonly reason: string, readonly log: CallLog = {}, readonly mayHaveActed = false) {
    super(`gateway unavailable: ${reason}`);
    this.name = 'ProviderUnavailable';
  }
}

export type CallbackError = 'decryption_failed' | 'invalid_signature' | 'replay_detected' | 'validation_failed';

/** A callback refused before it reached the database (integration §4.6). The detail is for our log only. */
export class CallbackRefused extends Error {
  constructor(readonly status: 400 | 401 | 409 | 422, readonly error: CallbackError, readonly detail: string) {
    super(`callback refused: ${error} (${detail})`);
    this.name = 'CallbackRefused';
  }
}

/** Push channels and how they reach the gateway (integration §5). */
export const PUSH_ROUTES: Record<PushRequest['channel'], { call: 'G2'; pushType: 1 | 2 } | { call: 'G3'; psp: string }> = {
  MPESA: { call: 'G3', psp: 'Mpesa' },
  MIXX: { call: 'G3', psp: 'Tigo' },
  AIRTEL: { call: 'G3', psp: 'Airtel' },
  HALOPESA: { call: 'G3', psp: 'Halopesa' },
  AZAMPESA: { call: 'G3', psp: 'Azampesa' },
  TPESA: { call: 'G2', pushType: 2 },
  JAMII_WALLET: { call: 'G2', pushType: 1 },
};

export const isPushChannel = (c: string): c is PushRequest['channel'] => c in PUSH_ROUTES;

/** PAYMENTS_PROVIDER=off: no payments (checkout refuses first); anything that still calls is told the gateway is unavailable. */
export class NoPaymentProvider implements PaymentProvider {
  readonly name = 'off';

  issueBill(): Promise<BillIssued> {
    return Promise.reject(new ProviderUnavailable('payments are off'));
  }

  startPush(): Promise<ProviderAccepted> {
    return Promise.reject(new ProviderUnavailable('payments are off'));
  }

  startCard(): Promise<CardStarted> {
    return Promise.reject(new ProviderUnavailable('payments are off'));
  }

  queryStatus(): Promise<ProviderStatus> {
    return Promise.reject(new ProviderUnavailable('payments are off'));
  }

  openCallback(): OpenedCallback {
    throw new CallbackRefused(401, 'invalid_signature', 'payments are off');
  }
}
