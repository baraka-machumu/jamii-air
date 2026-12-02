// The real adapter against the gateway stand-in (tracker P2.3, P2.13; integration §3, §4; security
// doc SP-01…03, SP-09, SP-20). The stand-in opens what we send with the gateway's test key and checks
// our signature and checksum, so a pass here means the gateway would read us too.
import type { Redis } from 'ioredis';
import type { JamiiConfig } from '../../config/app-config.js';
import { gatewayCallback, STAND_IN, type StandIn, startGatewayStandIn } from '../../../test/gateway-stand-in.js';
import { eatDateTime, JamiiGatewayProvider } from './jamii-gateway.provider.js';
import { CallbackRefused, ProviderRefused, ProviderUnavailable } from './payment-provider.js';

/** Just enough of Redis for the card token. */
function memoryRedis(): Redis {
  const store = new Map<string, string>();
  return { get: async (k: string) => store.get(k) ?? null, set: async (k: string, v: string) => { store.set(k, v); return 'OK'; } } as unknown as Redis;
}

function configFor(url: string): JamiiConfig {
  return {
    baseUrl: url, pushBaseUrl: url, clientId: STAND_IN.clientId, clientSecret: STAND_IN.clientSecret, kid: STAND_IN.kid,
    gatewayPublicKey: STAND_IN.gatewayPublicKey, channelId: '7', extSystemCode: 'KDL', requestedByCode: 'KDL01', fspCode: '501',
    callbackUrl: 'https://api.kidili.test/api/v1/payments/callback', callbackClientId: STAND_IN.callbackClientId,
    callbackClientSecret: STAND_IN.callbackSecret, callbackKeys: new Map([[STAND_IN.callbackKid, STAND_IN.callbackPrivateKey]]),
    callbackAllowedIps: ['10.26.203.99'], replayWindowS: 300, card: { baseUrl: url, merchantCode: STAND_IN.merchantCode, apiKey: STAND_IN.apiKey },
  };
}

describe('JamiiGatewayProvider against the gateway stand-in', () => {
  let gw: StandIn;
  let provider: JamiiGatewayProvider;

  beforeAll(async () => {
    gw = await startGatewayStandIn();
  });
  afterAll(() => gw.close());
  beforeEach(() => {
    provider = new JamiiGatewayProvider(configFor(gw.url), memoryRedis());
  });

  const bill = { reference: 'KDL-2051', amountTzs: 21000, merchantCode: '55667788', buyerName: 'Amina', orderNumber: 2051, expiresAt: new Date('2026-11-20T12:00:00Z') };

  it('G1: a bill the gateway can read, signed and check-summed, with our fields', async () => {
    const issued = await provider.issueBill(bill);
    expect(issued.gatewayRef).toMatch(/^JL/);
    expect(issued.qrPayload).toContain(issued.gatewayRef);
    const call = gw.received.at(-1)!;
    expect(call).toMatchObject({ path: '/bills/create-or-update', signatureOk: true, checksumOk: true });
    expect(call.body).toMatchObject({
      jamiiSrvBillRef: 'KDL-2051', requestRefNo: 'KDL-2051', requestBillAmount: 21000, merchantCode: '55667788', billCurrency: 'TZS',
      keyword: 'INSERT_BILL', isGvtService: false, requestChannelID: 7, requestDescription: 'Kidili order 2051',
      requestBillExpiryDate: '2026-11-20 15:10:00', callback_url: 'https://api.kidili.test/api/v1/payments/callback', client_id: STAND_IN.clientId,
    });
    expect(Number.isInteger(call.body.requestBillAmount)).toBe(true);
    expect(issued.log).not.toHaveProperty('key');
  });

  it('G1 refused or broken: refused with the gateway’s words, or unavailable', async () => {
    gw.queue('/bills/create-or-update', { status: 200, body: { Status: 1, Error: true, Message: 'Invalid merchant' } });
    await expect(provider.issueBill(bill)).rejects.toMatchObject({ name: 'ProviderRefused', gatewayMessage: 'Invalid merchant' });
    gw.queue('/bills/create-or-update', { status: 200, body: { Status: 0, Error: false, Message: 'OK', Data: {} } });
    await expect(provider.issueBill(bill)).rejects.toBeInstanceOf(ProviderRefused); // no reference, not ready (OR-09)
    gw.queue('/bills/create-or-update', { status: 502, body: 'Bad gateway' });
    await expect(provider.issueBill(bill)).rejects.toBeInstanceOf(ProviderUnavailable);
  });

  it('G3 for M-Pesa and G2 for T-Pesa, with the fields each wants', async () => {
    const { gatewayRef } = await provider.issueBill(bill);
    const push = { attemptId: 'a1', msisdn: '255754123456', amountTzs: 21000, billReference: 'KDL-2051', gatewayRef, merchantCode: '55667788' };
    await provider.startPush({ ...push, channel: 'MPESA' });
    expect(gw.received.at(-1)).toMatchObject({ path: '/bills/push-request-other-fsp', signatureOk: true,
      body: { push_type: 1, msisdn: '255754123456', psp: 'Mpesa', jamii_srv_bill_ref: gatewayRef } });
    expect(gw.received.at(-1)!.body).not.toHaveProperty('amount');

    const accepted = await provider.startPush({ ...push, channel: 'TPESA' });
    expect(accepted.log.msisdn).toBe('…456'); // never the whole number in a log (SP-11)
    expect(gw.received.at(-1)).toMatchObject({ path: '/bills/push-request', signatureOk: true, checksumOk: true, body: {
      push_type: 2, fsp_code: '501', boq_ref_no: 'KDL-2051', utility_code: '55667788', beneficiary_account: '55667788', charges: 0, amount: 21000,
      message: 'Ingiza PIN kulipia TSH 21000.00' } });
    expect(gw.received.at(-1)!.body).not.toHaveProperty('service_code');

    await expect(provider.startPush({ ...push, msisdn: '255754123450', channel: 'AIRTEL' }))
      .rejects.toMatchObject({ gatewayMessage: 'Invalid MSISDN format' });
  });

  it('G4 and G5: one token for everyone, renewed once on 401; paid only when IsPaid', async () => {
    const { gatewayRef } = await provider.issueBill(bill);
    const card = await provider.startCard({ attemptId: 'a1', gatewayRef, returnUrl: 'https://api.kidili.test/api/v1/pay/return?a=a1' });
    expect(card.redirectUrl).toBe(`https://card.example.test/pay/${gatewayRef}`);
    const tokens = gw.received.filter((r) => r.path === '/ecom/auth/generate_token').length;
    const noG7 = () => gw.queue('/bills/status', { status: 404, body: { Status: 1, Error: true, Message: 'Not found' } }); // the card host is the fallback
    noG7();
    expect((await provider.queryStatus(gatewayRef)).paid).toBe(false);
    noG7();
    expect(gw.received.filter((r) => r.path === '/ecom/auth/generate_token')).toHaveLength(tokens); // reused

    const ref = gw.pay(gatewayRef);
    gw.queue('/ecom/payments/confirmation', { status: 401, body: { Status: 1, Message: 'Token expired' } });
    const status = await provider.queryStatus(gatewayRef);
    expect(status).toMatchObject({ paid: true, paymentRef: ref, channel: 'VISA' });
    expect(gw.received.filter((r) => r.path === '/ecom/auth/generate_token')).toHaveLength(tokens + 1);
    expect(gw.received.at(-1)!.authorization).not.toMatch(/^Bearer /);
  });

  it('opens the circuit after five unusable answers in a row, for a minute (SP-20)', async () => {
    let now = Date.now();
    const p = new JamiiGatewayProvider(configFor(gw.url), memoryRedis(), () => now);
    for (let i = 0; i < 5; i++) gw.queue('/bills/create-or-update', { status: 503, body: 'down' });
    for (let i = 0; i < 5; i++) await expect(p.issueBill(bill)).rejects.toBeInstanceOf(ProviderUnavailable);
    const before = gw.received.length;
    await expect(p.issueBill(bill)).rejects.toMatchObject({ reason: 'circuit open' });
    expect(gw.received).toHaveLength(before); // not even tried
    now += 61_000;
    await expect(p.issueBill(bill)).resolves.toMatchObject({ gatewayRef: expect.stringMatching(/^JL/) });
  });

  it('G7: asks the bill gateway about a bill paid any way, sealed when it wants the packet; no card settings needed', async () => {
    const p = new JamiiGatewayProvider({ ...configFor(gw.url), card: null }, memoryRedis());
    const { gatewayRef } = await p.issueBill(bill);
    expect(await p.queryStatus(gatewayRef)).toMatchObject({ paid: false, amountTzs: 21000 });
    expect(gw.received.at(-2)!.body).toEqual({ jamiiSrvBillRef: gatewayRef, client_id: STAND_IN.clientId, timestamp: expect.any(Number) });
    expect(gw.received.at(-1)).toMatchObject({ path: '/bills/status', signatureOk: true, checksumOk: true, body: { jamiiSrvBillRef: gatewayRef } });
    const ref = gw.pay(gatewayRef);
    const status = await p.queryStatus(gatewayRef);
    expect(status).toMatchObject({ paid: true, paymentRef: ref, channel: '505', amountTzs: 21000 });
    expect(JSON.stringify(status)).not.toContain('Payer'); // the payer's name and account are not kept (SP-11)
    // A gateway that takes plain JSON answers at once; another bill's answer, or none, is refused.
    const plain = (Data: object) => ({ status: 200, body: { Status: 0, Error: false, Message: 'OK', Data } });
    gw.queue('/bills/status', plain({ JamiiSrvBillRef: gatewayRef, IsPaid: false, RequestBillAmount: 21000 }));
    expect((await p.queryStatus(gatewayRef)).paid).toBe(false);
    gw.queue('/bills/status', plain({ JamiiSrvBillRef: 'JL99OTHER', IsPaid: true }));
    await expect(p.queryStatus(gatewayRef)).rejects.toMatchObject({ gatewayMessage: 'The gateway answered about another bill' });
    gw.queue('/bills/status', plain({}));
    await expect(p.queryStatus(gatewayRef)).rejects.toBeInstanceOf(ProviderRefused);
    // Production's own answer (2026-12-02): camelCase, no `Error` before `Data`, the payer's details beside it.
    gw.queue('/bills/status', { status: 200, body: { Status: 0, Message: 'Bill retrieved successfully', Data: { srvBillID: '2348', requestChannelID: 1,
      jamiiSrvBillRef: gatewayRef, requestRefNo: 'KDL-2051', requestBillAmount: 21000, isPaid: true, paidDate: '2026-12-02T10:11:10.153Z',
      paymentRefNo: 'AZM01TEST', paidChannel: 'Tigo', isPaymentNoficationSent: false, merchantCode: '55667788', payerName: 'X', payerAccnt: 'Y' }, Error: false } });
    expect(await p.queryStatus(gatewayRef)).toMatchObject({ paid: true, paymentRef: 'AZM01TEST', channel: 'Tigo', amountTzs: 21000 });
    gw.queue('/bills/status', plain({ jamiiSrvBillRef: gatewayRef, isPaid: null }));
    await expect(p.queryStatus(gatewayRef)).rejects.toBeInstanceOf(ProviderRefused);
  });

  it('one host down does not pause the other: the card host failing leaves bills and pushes working', async () => {
    const card = await startGatewayStandIn();
    const config = configFor(gw.url);
    const p = new JamiiGatewayProvider({ ...config, card: { ...config.card!, baseUrl: card.url } }, memoryRedis());
    for (let i = 0; i < 5; i++) card.queue('/ecom/auth/generate_token', { status: 503, body: 'down' });
    // (G7 refuses an unknown bill, so each asks the card host.)
    for (let i = 0; i < 5; i++) await expect(p.queryStatus('JL01')).rejects.toBeInstanceOf(ProviderUnavailable);
    await expect(p.queryStatus('JL01')).rejects.toMatchObject({ reason: 'circuit open' });
    await expect(p.issueBill(bill)).resolves.toMatchObject({ gatewayRef: expect.stringMatching(/^JL/) });
    await card.close();
  });

  it('says whether an unanswered push may be on the phone: a 5xx may, a refused connection or an open circuit may not', async () => {
    const { gatewayRef } = await provider.issueBill(bill);
    const push = { attemptId: 'a1', channel: 'MIXX' as const, msisdn: '255714123456', amountTzs: 21000, billReference: 'KDL-2051', gatewayRef, merchantCode: '55667788' };
    gw.queue('/bills/push-request-other-fsp', { status: 504, body: 'Gateway timeout' });
    await expect(provider.startPush(push)).rejects.toMatchObject({ name: 'ProviderUnavailable', mayHaveActed: true });
    const closed = await startGatewayStandIn();
    await closed.close();
    const nowhere = new JamiiGatewayProvider(configFor(closed.url), memoryRedis());
    await expect(nowhere.startPush(push)).rejects.toMatchObject({ name: 'ProviderUnavailable', mayHaveActed: false });
  });

  describe('opening a callback (G6)', () => {
    const data = { jamiiSrvBillRef: 'JL01', paymentRefNno: 'P-1', requestRefNo: 'KDL-2051', resultCode: 0, amount: 21000, merchantCode: '55667788' };
    const headers = (sig: string) => ({ signature: sig });

    it('accepts the gateway’s, from its address', () => {
      const { packet, signature } = gatewayCallback(data);
      const opened = provider.openCallback(packet, headers(signature), '::ffff:10.26.203.99');
      expect(opened.fields).toMatchObject({ reference: 'P-1', billReference: 'KDL-2051', outcome: 'SUCCESS', amountTzs: 21000, merchantCode: '55667788' });
      expect(JSON.stringify(opened.payload)).not.toContain('client_id');
    });

    it('refuses another address, a forged or missing signature, a changed checksum, an old timestamp, a broken packet', () => {
      const ok = gatewayCallback(data);
      const refused = (fn: () => unknown) => {
        try {
          fn();
        } catch (e) {
          return e instanceof CallbackRefused ? `${e.status} ${e.error}` : String(e);
        }
        return 'accepted';
      };
      expect(refused(() => provider.openCallback(ok.packet, headers(ok.signature), '203.0.113.9'))).toBe('401 invalid_signature');
      const forged = gatewayCallback(data, { secret: 'not-the-gateway-secret-0123456789abcdef' });
      expect(refused(() => provider.openCallback(forged.packet, headers(forged.signature), '10.26.203.99'))).toBe('401 invalid_signature');
      expect(refused(() => provider.openCallback(ok.packet, {}, '10.26.203.99'))).toBe('401 invalid_signature');
      const stranger = gatewayCallback(data, { clientId: 'someone-else' });
      expect(refused(() => provider.openCallback(stranger.packet, headers(stranger.signature), '10.26.203.99'))).toBe('401 invalid_signature');
      const old = gatewayCallback(data, { timestamp: Math.floor(Date.now() / 1000) - 301 });
      expect(refused(() => provider.openCallback(old.packet, headers(old.signature), '10.26.203.99'))).toBe('409 replay_detected');
      const bytes = Buffer.from(ok.packet.payload, 'base64');
      bytes[3] ^= 1;
      expect(refused(() => provider.openCallback({ ...ok.packet, payload: bytes.toString('base64') }, headers(ok.signature), '10.26.203.99')))
        .toBe('400 decryption_failed');
      expect(refused(() => provider.openCallback({ kid: 'x' }, headers(ok.signature), '10.26.203.99'))).toBe('422 validation_failed');
      const noRef = gatewayCallback({ resultCode: 0 });
      expect(refused(() => provider.openCallback(noRef.packet, headers(noRef.signature), '10.26.203.99'))).toBe('422 validation_failed');
    });
  });

  it('writes the bill expiry in East Africa Time', () => {
    expect(eatDateTime(new Date('2026-11-20T21:30:00Z'))).toBe('2026-11-21 00:30:00');
  });
});
