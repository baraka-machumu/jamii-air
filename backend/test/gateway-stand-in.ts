// A stand-in for the Jamii billing gateway (design §15; integration §2–§4), for the provider's unit
// tests and the e2e suite. It does what the gateway does with what Kidili sends: opens the packet
// with the gateway's (test) private key, checks the signature with Kidili's client secret and the
// checksum, refuses what the gateway would refuse, and answers in the gateway's shapes. It can also
// call Kidili back the way the gateway does (encrypted to our callback key, signed with the callback
// secret). Test keys only (test/fixtures/jamii).
import { createPrivateKey, createPublicKey, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { checksum, openPacket, sealPacket, signature } from '../src/infrastructure/payments/jamii-envelope.js';

const FIXTURES = join(import.meta.dirname, 'fixtures', 'jamii');
const pem = (name: string) => readFileSync(join(FIXTURES, name), 'utf8');

export const STAND_IN = {
  clientId: 'kidili-test',
  clientSecret: 'kidili-test-client-secret-0123456789abcdef',
  kid: 'kidili-test-1',
  callbackClientId: 'gateway-test',
  callbackSecret: 'gateway-test-callback-secret-0123456789abcdef',
  callbackKid: 'kidili-callback-test',
  merchantCode: 'CARD-MERCHANT-1',
  apiKey: 'card-api-key',
  gatewayPublicKeyFile: join(FIXTURES, 'gateway-test-public.pem'),
  callbackPrivateKeyFile: join(FIXTURES, 'callback-test-private.pem'),
  gatewayPublicKey: createPublicKey(pem('gateway-test-public.pem')),
  callbackPrivateKey: createPrivateKey(pem('callback-test-private.pem')),
};

const gatewayPrivate = createPrivateKey(pem('gateway-test-private.pem'));
const callbackPublic = createPublicKey(pem('callback-test-public.pem'));

export interface Received {
  path: string;
  /** The decrypted payload (bill and push calls), or the plain body (card calls). */
  body: Record<string, unknown>;
  signatureOk: boolean | null;
  checksumOk: boolean | null;
  authorization: string | null;
}

export interface StandIn {
  url: string;
  received: Received[];
  /** Bills the stand-in made: gateway ref → our reference and amount. */
  bills: Map<string, { reference: string; amount: number; paidRef: string | null }>;
  /** Mark a bill paid, as if the buyer paid on the card page (G5 then says IsPaid). */
  pay(gatewayRef: string): string;
  /** The next answers on a path, in order, before falling back to the normal behaviour. */
  queue(path: string, ...answers: { status: number; body: unknown }[]): void;
  close(): Promise<void>;
}

export async function startGatewayStandIn(): Promise<StandIn> {
  const received: Received[] = [];
  const bills = new Map<string, { reference: string; amount: number; paidRef: string | null }>();
  const queued = new Map<string, { status: number; body: unknown }[]>();
  let token = `tok-${randomBytes(4).toString('hex')}`;

  const server: Server = createServer((req, res) => {
    void readBody(req).then((raw) => {
      const path = (req.url ?? '').split('?')[0];
      const send = (status: number, body: unknown) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
      const next = queued.get(path)?.shift();
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(raw || '{}') as Record<string, unknown>;
      } catch {
        // not JSON
      }

      // ── The envelope calls (G1, G2, G3) ──
      if (path.startsWith('/bills/')) {
        // G7 in production takes only the sealed packet, and says so.
        if (path === '/bills/status' && !('payload' in parsed)) {
          received.push({ path, body: parsed, signatureOk: null, checksumOk: null, authorization: null });
          if (next) return send(next.status, next.body);
          return send(400, { Status: 1, Error: true, ErrorCode: 'GEN-4000', Message: 'Missing required fields: kid, payload', Data: [] });
        }
        let data: Record<string, unknown>;
        try {
          data = openPacket(parsed, new Map([['gateway', gatewayPrivate]])).data;
        } catch {
          send(400, { Status: 1, Error: true, Message: 'Invalid request payload' });
          return;
        }
        const sig = String(req.headers.signature ?? '');
        const signatureOk = sig === signature(String(data.client_id), Number(data.timestamp), String(parsed.payload), STAND_IN.clientSecret);
        const { checksum: sent, ...rest } = data;
        const checksumOk = sent === checksum(rest);
        received.push({ path, body: data, signatureOk, checksumOk, authorization: null });
        if (next) return send(next.status, next.body);
        if (!signatureOk || data.client_id !== STAND_IN.clientId) return send(401, { Status: 1, Error: true, ErrorCode: 'GEN-4011', Message: 'Invalid signature' });
        if (!checksumOk) return send(400, { Status: 1, Error: true, Message: 'Checksum mismatch' });
        if (Math.abs(Date.now() / 1000 - Number(data.timestamp)) > 300) return send(401, { Status: 1, Error: true, ErrorCode: 'GEN-4001', Message: 'Request expired' });

        if (path === '/bills/create-or-update') {
          const ref = `JL${randomBytes(5).toString('hex').toUpperCase()}`;
          bills.set(ref, { reference: String(data.requestRefNo), amount: Number(data.requestBillAmount), paidRef: null });
          return send(200, { Status: 0, Error: false, Message: 'Bill created', Data: { QrPayload: `000201010212${ref}`, jamiiSrvBillRef: ref } });
        }
        if (path === '/bills/push-request') {
          if ('service_code' in data || !('charges' in data)) return send(400, { Status: 1, Error: true, Message: 'Invalid request payload' });
          return send(200, { Status: 0, Error: false, Message: 'Push request sent' });
        }
        if (path === '/bills/push-request-other-fsp') {
          if (String(data.msisdn).endsWith('0')) return send(200, { Status: 1, Error: true, Message: 'Invalid MSISDN format' });
          if (!bills.has(String(data.jamii_srv_bill_ref))) return send(200, { Status: 1, Error: true, Message: 'Bill not found' });
          return send(200, { Status: 0, Error: false, Message: 'Push request sent', Data: { transaction_id: `TX${randomBytes(3).toString('hex')}` } });
        }
        if (path === '/bills/status') {
          const ref = String(data.jamiiSrvBillRef);
          const bill = bills.get(ref);
          if (!bill) return send(200, { Status: 1, Error: true, Message: 'Bill not found', Data: [] });
          return send(200, { Status: 0, Error: false, Message: 'Bill retrieved successfully', Data: { JamiiSrvBillRef: ref, RequestBillNo: bill.reference,
            RequestBillAmount: bill.amount, IsPaid: Boolean(bill.paidRef), PaymentRefNo: bill.paidRef, PaidChannel: bill.paidRef ? '505' : null,
            PayerName: 'Test Payer', PayerAccnt: '0000000000' } });
        }
        return send(404, { Status: 1, Error: true, Message: 'Not found' });
      }

      // ── The card host (G4, G5) ──
      const authorization = typeof req.headers.authorization === 'string' ? req.headers.authorization : null;
      received.push({ path, body: parsed, signatureOk: null, checksumOk: null, authorization });
      if (next) return send(next.status, next.body);
      if (path === '/ecom/auth/generate_token') {
        if (parsed.merchant_code !== STAND_IN.merchantCode || parsed.api_key !== STAND_IN.apiKey) return send(401, { Status: 1, Message: 'Invalid credentials' });
        token = `tok-${randomBytes(4).toString('hex')}`;
        return send(200, { Status: 0, Error: false, Data: { token } });
      }
      if (authorization !== token) return send(401, { Status: 1, Error: true, Message: 'Token expired' });
      if (path === '/ecom/payments/card_network') {
        return send(200, { Status: 0, Error: false, Data: { redirectURL: `https://card.example.test/pay/${String(parsed.jamii_srv_bill_ref)}` } });
      }
      if (path === '/ecom/payments/confirmation') {
        const bill = bills.get(String(parsed.jamii_srv_bill_ref));
        return send(200, { Status: 0, Error: false, Message: 'OK',
          Data: { IsPaid: Boolean(bill?.paidRef), PaidChannel: bill?.paidRef ? 'VISA' : null, PaymentRefNo: bill?.paidRef ?? null, RequestBillNo: bill?.reference } });
      }
      return send(404, { Status: 1, Message: 'Not found' });
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  server.unref();
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    url, received, bills,
    pay(gatewayRef) {
      const bill = bills.get(gatewayRef);
      if (!bill) throw new Error(`no bill ${gatewayRef}`);
      bill.paidRef ??= `PAY-${randomBytes(4).toString('hex').toUpperCase()}`;
      return bill.paidRef;
    },
    queue(path, ...answers) {
      queued.set(path, [...(queued.get(path) ?? []), ...answers]);
    },
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

/**
 * A callback as the gateway sends it (integration §3.2, §4.6): the enveloped shape, encrypted to our
 * callback public key and signed with the callback secret. `override` changes fields; `sign` and
 * `secret` make forged ones.
 */
export function gatewayCallback(data: Record<string, unknown>, opts: { timestamp?: number; secret?: string; clientId?: string; withChecksum?: boolean } = {}) {
  const body: Record<string, unknown> = {
    Status: 0, Error: false, Message: 'Payment processed', Data: data,
    client_id: opts.clientId ?? STAND_IN.callbackClientId, timestamp: opts.timestamp ?? Math.floor(Date.now() / 1000),
  };
  if (opts.withChecksum !== false) body.checksum = checksum(body);
  const packet = sealPacket(body, callbackPublic, STAND_IN.callbackKid);
  return {
    packet,
    signature: signature(String(body.client_id), body.timestamp as number, packet.payload, opts.secret ?? STAND_IN.callbackSecret),
  };
}

/** The environment that makes the API use the real adapter against this stand-in. */
export function standInEnv(url: string): Record<string, string> {
  return {
    PAYMENTS_PROVIDER: 'jamii',
    JAMII_GW_BASE_URL: url,
    JAMII_GW_PUSH_BASE_URL: url,
    JAMII_GW_CLIENT_ID: STAND_IN.clientId,
    JAMII_GW_CLIENT_SECRET: STAND_IN.clientSecret,
    JAMII_GW_KID: STAND_IN.kid,
    JAMII_GW_PUBLIC_KEY_FILE: STAND_IN.gatewayPublicKeyFile,
    JAMII_GW_CHANNEL_ID: '7',
    JAMII_GW_EXT_SYSTEM_CODE: 'KDL',
    JAMII_GW_REQUESTED_BY_CODE: 'KDL01',
    JAMII_CALLBACK_URL: 'http://127.0.0.1/api/v1/payments/callback',
    JAMII_CALLBACK_CLIENT_ID: STAND_IN.callbackClientId,
    JAMII_CALLBACK_CLIENT_SECRET: STAND_IN.callbackSecret,
    JAMII_CALLBACK_KID: STAND_IN.callbackKid,
    JAMII_CALLBACK_PRIVATE_KEY_FILE: STAND_IN.callbackPrivateKeyFile,
    JAMII_CALLBACK_ALLOWED_IPS: '127.0.0.1,::1',
    CARD_GW_BASE_URL: url,
    CARD_GW_MERCHANT_CODE: STAND_IN.merchantCode,
    CARD_GW_API_KEY: STAND_IN.apiKey,
  };
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk: Buffer) => { raw += chunk.toString(); });
    req.on('end', () => resolve(raw));
  });
}
