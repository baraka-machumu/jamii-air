// The Jamii billing gateway (integration §2–§4; design §8.2; security doc SP-01…05, SP-09, SP-11,
// SP-20). G1 bill, G2 / G3 push, G4 card checkout, G5 card status, G7 bill status: outbound calls. G6 callback: opened
// and checked here, applied by the payments module. Every call has a timeout (15 s unless the portal sets
// another, Schema §33); five unusable
// answers in a row from a host open that host's circuit breaker for a minute (the bill gateway and the
// card host are different systems: one being down must not stop the other).
// A call that may have reached the gateway without an answer says so (mayHaveActed). Logs carry which call, our reference, the
// HTTP status, the gateway's Status / ErrorCode / Message and the time taken — never a secret, the
// card token, the envelope's key or hmac, a whole phone number or a decrypted callback.
import type { IncomingHttpHeaders } from 'node:http';
import { Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { JamiiConfig } from '../../config/app-config.js';
import { amount as wholeShillings, readCallback } from './callback-fields.js';
import { payloadOf } from './fake-payment.provider.js';
import { checksum, openPacket, PacketError, safeEqual, sealPacket, signature, withChecksum } from './jamii-envelope.js';
import {
  type BillIssued, type BillRequest, type CallLog, CallbackRefused, type CardRequest, type CardStarted, type OpenedCallback,
  type PaymentProvider, type ProviderAccepted, ProviderRefused, type ProviderStatus, ProviderUnavailable, PUSH_ROUTES, type PushRequest,
} from './payment-provider.js';

/** What the portal may change while the process runs (Schema §33); the defaults are the server's own. */
export interface LiveGatewaySettings {
  callbackAllowedIps(): string[];
  gatewayTimeoutMs(): number;
}

const BREAKER_FAILURES = 5;
const BREAKER_OPEN_MS = 60_000;
/** The card token lives 10 minutes; ours expires a minute earlier (SP-09). */
const CARD_TOKEN_KEY = 'payments:card-token';
const CARD_TOKEN_TTL_S = 9 * 60;
/** The bill on the gateway lives 10 minutes past the order's deadline (design §5.4). */
const BILL_GRACE_MS = 10 * 60_000;

interface GatewayAnswer {
  Status?: unknown;
  Error?: unknown;
  Message?: unknown;
  ErrorCode?: unknown;
  Data?: unknown;
}

export class JamiiGatewayProvider implements PaymentProvider {
  readonly name = 'jamii';
  private readonly logger = new Logger('Payments');
  private readonly breakers = new Map<string, { failures: number; openUntil: number }>();

  constructor(
    private readonly gw: JamiiConfig,
    private readonly redis: Redis,
    private readonly now: () => number = Date.now,
    private readonly live: LiveGatewaySettings = { callbackAllowedIps: () => gw.callbackAllowedIps, gatewayTimeoutMs: () => 15_000 },
  ) {}

  // ── G1 ──
  async issueBill(bill: BillRequest): Promise<BillIssued> {
    const business = {
      jamiiSrvBillRef: bill.reference,
      requestChannelID: /^\d{1,9}$/.test(this.gw.channelId) ? Number(this.gw.channelId) : this.gw.channelId, // a number, as the ordering platform sends
      requestRefNo: bill.reference,
      requestBillNo: bill.reference,
      requestBillAmount: bill.amountTzs,
      extSystemCode: this.gw.extSystemCode,
      billCurrency: 'TZS',
      requestApplicantName: bill.buyerName.slice(0, 100),
      requestDescription: `Kidili order ${bill.orderNumber}`,
      requestBillExpiryDate: eatDateTime(new Date(bill.expiresAt.getTime() + BILL_GRACE_MS)),
      isGvtService: false,
      requestedByCode: this.gw.requestedByCode,
      merchantCode: bill.merchantCode,
      keyword: 'INSERT_BILL',
      callback_url: this.gw.callbackUrl,
    };
    const { answer, log } = await this.sealed('G1', `${this.gw.baseUrl}/bills/create-or-update`, business, bill.reference);
    const data = isObject(answer.Data) ? answer.Data : {};
    const gatewayRef = str(data.jamiiSrvBillRef) ?? str(data.JamiiSrvBillRef);
    if (answer.Status !== 0 || answer.Error === true || !gatewayRef) {
      throw new ProviderRefused(str(answer.Message) ?? 'The bill was not created', log);
    }
    return { gatewayRef, qrPayload: str(data.QrPayload), log: { ...log, gatewayRef } };
  }

  // ── G2 / G3 ──
  async startPush(push: PushRequest): Promise<ProviderAccepted> {
    const route = PUSH_ROUTES[push.channel];
    let url: string;
    let business: Record<string, unknown>;
    if (route.call === 'G2') {
      // Field order as in the gateway's sample; no service_code, and charges must be there (integration §4.2).
      url = `${this.gw.pushBaseUrl}/bills/push-request`;
      business = {
        push_type: route.pushType, msisdn: push.msisdn, fsp_code: this.gw.fspCode, boq_ref_no: push.billReference,
        utility_code: push.merchantCode, beneficiary_account: push.merchantCode, charges: 0, amount: push.amountTzs,
        message: `Ingiza PIN kulipia TSH ${push.amountTzs}.00`, call_back_url: this.gw.callbackUrl,
      };
    } else {
      url = `${this.gw.baseUrl}/bills/push-request-other-fsp`;
      business = { push_type: 1, msisdn: push.msisdn, psp: route.psp, jamii_srv_bill_ref: push.gatewayRef };
    }
    const { answer, log } = await this.sealed(route.call, url, business, push.billReference, { msisdn: `…${push.msisdn.slice(-3)}`, channel: push.channel });
    const refused = route.call === 'G3' ? answer.Status !== 0 || answer.Error === true : answer.Error === true;
    if (refused) throw new ProviderRefused(str(answer.Message) ?? 'The payment request was refused', log);
    const data = isObject(answer.Data) ? answer.Data : {};
    return { providerRef: str(data.transaction_id) ?? str(data.transactionId) ?? str(data.reference), message: str(answer.Message), log };
  }

  // ── G4 ──
  async startCard(card: CardRequest): Promise<CardStarted> {
    const c = this.cardConfig();
    const { answer, log } = await this.withCardToken('G4', `${c.baseUrl}/ecom/payments/card_network`,
      { jamii_srv_bill_ref: card.gatewayRef, eco_returnUrl: card.returnUrl }, card.gatewayRef);
    const data = isObject(answer.Data) ? answer.Data : {};
    const redirectUrl = str(data.redirectURL) ?? str(data.redirectUrl);
    if (answer.Status !== 0 || answer.Error === true || !redirectUrl?.startsWith('https://')) {
      throw new ProviderRefused(str(answer.Message) ?? 'The card page could not be opened', log);
    }
    return { redirectUrl, log };
  }

  // ── G7, then G5 ──

  /**
   * Is the bill paid? The bill gateway answers for a bill paid any way (G7, integration §4.5a); the card
   * host's own answer (G5) is the fallback when G7 gives none and card is set up.
   */
  async queryStatus(gatewayRef: string): Promise<ProviderStatus> {
    try {
      return await this.billStatus(gatewayRef);
    } catch (error) {
      if (!this.gw.card || !(error instanceof ProviderRefused || error instanceof ProviderUnavailable)) throw error;
      return this.cardStatus(gatewayRef);
    }
  }

  private async billStatus(gatewayRef: string): Promise<ProviderStatus> {
    const url = `${this.gw.baseUrl}/bills/status`;
    const timestamp = Math.floor(this.now() / 1000);
    let result: { answer: GatewayAnswer; log: CallLog };
    try {
      // Plain JSON as documented; a gateway that wants the sealed packet says so, and did nothing. A read, so safe twice.
      result = await this.post('G7', url, { 'Content-Type': 'application/json', Accept: 'application/json' },
        { jamiiSrvBillRef: gatewayRef, client_id: this.gw.clientId, timestamp }, gatewayRef);
      if (WANTS_PACKET.test(str(result.answer.Message) ?? '')) result = await this.sealed('G7', url, { jamiiSrvBillRef: gatewayRef }, gatewayRef);
    } catch (error) {
      if (!(error instanceof ProviderRefused) || !WANTS_PACKET.test(error.gatewayMessage)) throw error;
      result = await this.sealed('G7', url, { jamiiSrvBillRef: gatewayRef }, gatewayRef);
    }
    const { answer, log } = result;
    const data = isObject(answer.Data) ? answer.Data : {};
    // Production answers in camelCase (isPaid, paymentRefNo; seen 2026-12-02); the ordering platform's code reads PascalCase.
    const field = (name: string): unknown => data[name] ?? data[name.charAt(0).toLowerCase() + name.slice(1)];
    const isPaid = field('IsPaid');
    if (Number(answer.Status) !== 0 || answer.Error === true || isPaid === undefined || isPaid === null) {
      throw new ProviderRefused(str(answer.Message) ?? 'The gateway gave no bill status', log);
    }
    const about = str(field('JamiiSrvBillRef'));
    if (about !== null && about !== gatewayRef) throw new ProviderRefused('The gateway answered about another bill', log);
    const paid = isPaid === true || isPaid === 1 || (typeof isPaid === 'string' && ['true', '1'].includes(isPaid.toLowerCase()));
    return { paid, paymentRef: str(field('PaymentRefNo')), channel: str(field('PaidChannel')), amountTzs: wholeShillings(field('RequestBillAmount')),
      message: str(answer.Message), log: { ...log, paid } };
  }

  private async cardStatus(gatewayRef: string): Promise<ProviderStatus> {
    const c = this.cardConfig();
    const { answer, log } = await this.withCardToken('G5', `${c.baseUrl}/ecom/payments/confirmation`, { jamii_srv_bill_ref: gatewayRef }, gatewayRef);
    const data = isObject(answer.Data) ? answer.Data : {};
    const paid = answer.Status === 0 && answer.Error === false && data.IsPaid === true;
    return { paid, paymentRef: str(data.PaymentRefNo), channel: str(data.PaidChannel), amountTzs: null, message: str(answer.Message), log: { ...log, paid } };
  }

  // ── G6 (integration §3.2, §4.6; SP-01…03) ──
  openCallback(body: unknown, headers: IncomingHttpHeaders, sourceIp: string): OpenedCallback {
    if (!this.live.callbackAllowedIps().map(normaliseIp).includes(normaliseIp(sourceIp))) {
      throw new CallbackRefused(401, 'invalid_signature', `source ${sourceIp} not allowed`);
    }
    let data: Record<string, unknown>;
    let payload: string;
    try {
      const opened = openPacket(body, this.gw.callbackKeys);
      data = opened.data;
      payload = opened.packet.payload;
    } catch (error) {
      const reason = error instanceof PacketError ? error.message : 'unreadable';
      throw new CallbackRefused(reason.startsWith('missing') || reason === 'not an object' ? 422 : 400,
        reason.startsWith('missing') || reason === 'not an object' ? 'validation_failed' : 'decryption_failed', reason);
    }

    const fields = readCallback(data);
    const header = headerOf(headers, 'signature') ?? headerOf(headers, 'x-signature');
    if (!fields.clientId || fields.timestamp === null) throw new CallbackRefused(422, 'validation_failed', 'client_id or timestamp missing');
    if (!header) throw new CallbackRefused(401, 'invalid_signature', 'no signature header');
    // The signature is the proof the gateway sent it; the envelope alone is not (integration §3.2).
    const timestampAsSent = rawTimestamp(data);
    const expected = signature(fields.clientId, timestampAsSent, payload, this.gw.callbackClientSecret);
    if (!safeEqual(expected, header.trim().toLowerCase())) {
      throw new CallbackRefused(401, 'invalid_signature', `signature mismatch (secret ${this.fingerprint()})`);
    }
    if (!safeEqual(fields.clientId, this.gw.callbackClientId)) throw new CallbackRefused(401, 'invalid_signature', 'unknown client_id');
    if (typeof data.checksum === 'string') {
      const { checksum: sent, ...rest } = data;
      if (!safeEqual(checksum(rest), String(sent).toLowerCase())) throw new CallbackRefused(401, 'invalid_signature', 'checksum mismatch');
    }
    if (Math.abs(this.now() / 1000 - fields.timestamp) > this.gw.replayWindowS) {
      throw new CallbackRefused(409, 'replay_detected', `timestamp ${fields.timestamp}`);
    }
    if (!fields.reference || !fields.billReference) throw new CallbackRefused(422, 'validation_failed', 'reference missing');
    return { fields, payload: payloadOf(fields) };
  }

  // ── Plumbing ──

  /** A signed, encrypted POST (G1, G2, G3; integration §3.1). */
  private sealed(call: string, url: string, business: Record<string, unknown>, reference: string, extra: CallLog = {}) {
    const payload = withChecksum(business, this.gw.clientId, Math.floor(this.now() / 1000));
    const packet = sealPacket(payload, this.gw.gatewayPublicKey, this.gw.kid);
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      signature: signature(this.gw.clientId, payload.timestamp as number, packet.payload, this.gw.clientSecret),
    };
    return this.post(call, url, headers, packet, reference, extra);
  }

  /** G4 / G5 with the shared card token; on 401 a new token and one retry (integration §4.4). */
  private async withCardToken(call: string, url: string, body: Record<string, unknown>, reference: string) {
    let token = await this.cardToken(false);
    let result = await this.post(call, url, { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: token }, body, reference, {}, true);
    if (result.status === 401) {
      token = await this.cardToken(true);
      result = await this.post(call, url, { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: token }, body, reference);
    }
    return result;
  }

  private async cardToken(renew: boolean): Promise<string> {
    if (!renew) {
      const cached = await this.redis.get(CARD_TOKEN_KEY);
      if (cached) return cached;
    }
    const c = this.cardConfig();
    const { answer, log } = await this.post('G4-token', `${c.baseUrl}/ecom/auth/generate_token`,
      { 'Content-Type': 'application/json', Accept: 'application/json' }, { merchant_code: c.merchantCode, api_key: c.apiKey }, 'card-token');
    const token = isObject(answer.Data) ? str(answer.Data.token) : null;
    if (answer.Status !== 0 || !token) throw new ProviderRefused(str(answer.Message) ?? 'No card token', log);
    await this.redis.set(CARD_TOKEN_KEY, token, 'EX', CARD_TOKEN_TTL_S);
    return token;
  }

  private cardConfig() {
    if (!this.gw.card) throw new ProviderRefused('Card payments are not set up', { call: 'G4' });
    return this.gw.card;
  }

  /**
   * One HTTP call. A 401 is returned (not thrown) when `allow401`, for the card token retry.
   * 5xx, timeouts and non-JSON answers are ProviderUnavailable and count towards the breaker.
   */
  private async post(call: string, url: string, headers: Record<string, string>, body: unknown, reference: string, extra: CallLog = {},
    allow401 = false): Promise<{ answer: GatewayAnswer; log: CallLog; status: number }> {
    const { pathname: path, host } = new URL(url);
    if (this.now() < this.breaker(host).openUntil) throw new ProviderUnavailable('circuit open', { call, path, reference, breaker: 'open' });
    const started = this.now();
    let res: Response;
    try {
      res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(this.live.gatewayTimeoutMs()) });
    } catch (error) {
      const code = connectionCode(error);
      const log = { call, path, reference, ...extra, error: code ?? (error instanceof Error ? error.name : 'error'), ms: this.now() - started };
      this.failed(host, log);
      throw new ProviderUnavailable(error instanceof Error ? error.message : String(error), log, !NEVER_CONNECTED.has(code ?? ''));
    }
    let answer: GatewayAnswer | null = null;
    try {
      const parsed: unknown = await res.json();
      if (isObject(parsed)) answer = parsed;
    } catch {
      // not JSON
    }
    const log: CallLog = {
      call, path, reference, ...extra, http: res.status, status: answer?.Status ?? null, errorCode: str(answer?.ErrorCode),
      message: str(answer?.Message), ms: this.now() - started,
    };
    if (res.status === 401 && allow401) return { answer: answer ?? {}, log, status: 401 };
    if (res.status >= 500 || !answer) {
      this.failed(host, log);
      throw new ProviderUnavailable(`HTTP ${res.status}${answer ? '' : ', not JSON'}`, log, res.status >= 500 || res.ok);
    }
    this.breaker(host).failures = 0;
    this.logger.log(log, 'gateway call');
    if (res.status >= 400) throw new ProviderRefused(str(answer.Message) ?? `HTTP ${res.status}`, log);
    return { answer, log, status: res.status };
  }

  private breaker(host: string): { failures: number; openUntil: number } {
    let b = this.breakers.get(host);
    if (!b) this.breakers.set(host, b = { failures: 0, openUntil: 0 });
    return b;
  }

  private failed(host: string, log: CallLog): void {
    const b = this.breaker(host);
    b.failures += 1;
    if (b.failures >= BREAKER_FAILURES) {
      b.openUntil = this.now() + BREAKER_OPEN_MS;
      b.failures = 0;
      this.logger.warn({ ...log, host, breaker: 'opened' }, 'gateway host unavailable; its calls are paused for a minute');
    } else {
      this.logger.warn(log, 'gateway unavailable');
    }
  }

  /** A short, non-reversible fingerprint of the callback secret, for "which secret was configured" (SP-01). */
  private fingerprint(): string {
    return signature('fingerprint', 0, 'kidili', this.gw.callbackClientSecret).slice(0, 8);
  }
}

/** How a gateway that takes only the sealed packet refuses plain JSON (GEN-4000). */
const WANTS_PACKET = /missing required fields?:.*\bkid\b.*\bpayload\b/i;

/** Failures where no connection was ever made: the gateway cannot have acted on the request. */
const NEVER_CONNECTED = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH', 'UND_ERR_CONNECT_TIMEOUT']);

/** fetch() wraps the socket's error: its code is on the cause. */
function connectionCode(error: unknown): string | null {
  const cause = error instanceof Error ? error.cause : undefined;
  const code = isObject(cause) || cause instanceof Error ? (cause as { code?: unknown }).code : undefined;
  return typeof code === 'string' ? code : null;
}

/** YYYY-MM-DD HH:mm:ss in East Africa Time (UTC+3, no daylight saving) — Q-G3's default. */
export function eatDateTime(at: Date): string {
  return new Date(at.getTime() + 3 * 3_600_000).toISOString().slice(0, 19).replace('T', ' ');
}

/** The timestamp exactly as the sender wrote it (top level or under Data): the signature is over its text. */
function rawTimestamp(data: Record<string, unknown>): string {
  const inner = isObject(data.Data) ? data.Data : isObject(data.data) ? data.data : {};
  const v = data.timestamp ?? inner.timestamp;
  return String(v);
}

function headerOf(headers: IncomingHttpHeaders, name: string): string | undefined {
  const v = headers[name];
  return Array.isArray(v) ? v[0] : v;
}

/** "::ffff:10.1.2.3" (IPv4 on a dual-stack socket) is 10.1.2.3. */
export function normaliseIp(ip: string): string {
  return ip.startsWith('::ffff:') ? ip.slice(7) : ip;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function str(v: unknown): string | null {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const s = String(v).trim();
  return s === '' ? null : s.slice(0, 500);
}
