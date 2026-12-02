// Kidili K6 end to end with the REAL gateway adapter (tracker P2.13; design §15; security doc §6.1)
// against the gateway stand-in: the API runs with PAYMENTS_PROVIDER=jamii, so checkout sends a real
// sealed G1, paying sends a real G3, and callbacks come in encrypted and signed over HTTP. Push
// success, failure and duplicate; forged, replayed, wrong-address and broken callbacks; wrong amount
// and wrong merchant held for the portal, which resolves one; an unknown bill; card settled by G5.
// Mixx by Yas from the prompt to the WebSocket: the callback pays the order and both people's apps hear
// it live. A push the gateway did not answer stays waiting. A card page left for another channel and
// paid anyway is found. The payment history (GET /payments) for the buyer and the seller.
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { gatewayCallback, type StandIn, standInEnv, startGatewayStandIn } from './gateway-stand-in.js';
import { PaymentEngine } from '../src/modules/payments/payment-engine.js';
import { adminSession, approvedSeller, as, backdate, createApp, expectConforms, listProduct, openApiDocument, phone, registerUser, type TestUser, waitFor } from './support.js';

describe('Payments through the real adapter and the gateway stand-in (e2e)', () => {
  let app: INestApplication<App>;
  let gw: StandIn;
  let admin: { id: string; accessToken: string };
  let seller: TestUser;
  let optionId: string;
  let lipaCode: string;

  beforeAll(async () => {
    gw = await startGatewayStandIn();
    Object.assign(process.env, standInEnv(gw.url));
    app = await createApp();
    await app.listen(0);
    admin = await adminSession(app, 'MODERATOR');
    seller = await approvedSeller(app, admin);
    optionId = (await listProduct(app, seller, { priceTzs: 21000, options: [{ label: 'One size', stock: 50 }] })).optionIds[0];
  });

  const sockets: Socket[] = [];
  /** A socket for the user that keeps every event it receives. */
  async function listen(user: TestUser): Promise<{ name: string; payload: Record<string, unknown> }[]> {
    const base = `http://127.0.0.1:${((app.getHttpServer() as unknown as Server).address() as AddressInfo).port}`;
    const socket = io(base, { path: '/api/v1/socket', transports: ['websocket'], auth: { token: user.accessToken }, reconnection: false, forceNew: true });
    sockets.push(socket);
    const events: { name: string; payload: Record<string, unknown> }[] = [];
    socket.onAny((name: string, payload: Record<string, unknown>) => events.push({ name, payload }));
    await new Promise<void>((resolve, reject) => {
      socket.on('connect', () => setTimeout(resolve, 150));
      socket.on('connect_error', reject);
    });
    return events;
  }

  afterAll(async () => {
    for (const s of sockets) s.disconnect();
    await app.close();
    await gw.close();
  });

  const callback = (body: unknown, signature?: string) => {
    const r = request(app.getHttpServer()).post('/api/v1/payments/callback').send(body as object);
    return signature ? r.set('signature', signature) : r;
  };

  /** A buyer with an order of one item (TSh 21,000), its bill issued by the stand-in. */
  async function orderFor(): Promise<{ buyer: TestUser; order: { id: string; number: number; bill: { reference: string } }; gatewayRef: string }> {
    const buyer = await registerUser(app, 'buyer');
    await as(app, buyer).put(`/api/v1/cart/items/${optionId}`).send({ quantity: 1 }).expect(200);
    const order = (await as(app, buyer).post('/api/v1/checkout').send({ sellerId: seller.id, fulfilment: 'DELIVERY',
      address: { text: 'Mtaa wa Uhuru 12' }, phone: phone(6) }).expect(201)).body;
    expect(order.bill.status).toBe('ISSUED');
    const g1 = gw.received.filter((r) => r.path === '/bills/create-or-update').at(-1)!;
    expect(g1).toMatchObject({ signatureOk: true, checksumOk: true, body: { requestRefNo: order.bill.reference, requestBillAmount: 21000 } });
    lipaCode = String(g1.body.merchantCode);
    const gatewayRef = [...gw.bills.entries()].find(([, b]) => b.reference === order.bill.reference)![0];
    return { buyer, order, gatewayRef };
  }

  const success = (order: { bill: { reference: string } }, gatewayRef: string, extra: Record<string, unknown> = {}) => ({
    jamiiSrvBillRef: gatewayRef, paymentRefNno: `PAY-${Math.random().toString(36).slice(2, 10)}`, resultCode: 0, resultMessage: 'Success',
    requestRefNo: order.bill.reference, requestBillNo: order.bill.reference, merchantCode: lipaCode, transactionId: 'TX-1', amount: 21000, ...extra,
  });

  it('push by M-Pesa (G3), the signed callback pays the order once; a duplicate is a duplicate', async () => {
    const { buyer, order, gatewayRef } = await orderFor();
    const pay = (await as(app, buyer).post(`/api/v1/orders/${order.id}/payments`).send({ channel: 'MPESA' }).expect(201)).body;
    expect(pay.status).toBe('SENT');
    expect(gw.received.at(-1)).toMatchObject({ path: '/bills/push-request-other-fsp', signatureOk: true, body: { psp: 'Mpesa', jamii_srv_bill_ref: gatewayRef } });

    const data = success(order, gatewayRef);
    const cb = gatewayCallback(data);
    expect((await callback(cb.packet, cb.signature).expect(200)).body).toEqual({ success: true, status: 'processed' });
    const again = gatewayCallback(data); // the gateway retries the same payment
    expect((await callback(again.packet, again.signature).expect(200)).body).toEqual({ success: true, status: 'duplicate' });
    expect((await as(app, buyer).get(`/api/v1/payments/${pay.id}`).expect(200)).body.status).toBe('SUCCEEDED');
    expect((await as(app, buyer).get(`/api/v1/orders/${order.id}`).expect(200)).body.status).toBe('PAID');
  });

  it('Mixx by Yas: the prompt goes out, the signed callback pays the order, and both apps hear it on the WebSocket; then the history', async () => {
    const { buyer, order, gatewayRef } = await orderFor();
    const buyerEvents = await listen(buyer);
    const sellerEvents = await listen(seller);
    const pay = (await as(app, buyer).post(`/api/v1/orders/${order.id}/payments`).send({ channel: 'MIXX', msisdn: '0714123456' }).expect(201)).body;
    expect(gw.received.at(-1)).toMatchObject({ path: '/bills/push-request-other-fsp', signatureOk: true, checksumOk: true,
      body: { push_type: 1, psp: 'Tigo', msisdn: '255714123456', jamii_srv_bill_ref: gatewayRef } });
    // The prompt is on the phone: the order cannot be cancelled under it.
    expect((await as(app, buyer).post(`/api/v1/orders/${order.id}/cancel`).expect(409)).body.error.code).toBe('PAYMENT_IN_PROGRESS');

    const data = success(order, gatewayRef);
    const cb = gatewayCallback(data);
    await callback(cb.packet, cb.signature).expect(200);
    const heard = (events: { name: string; payload: Record<string, unknown> }[], name: string, match: object) =>
      waitFor(async () => events.find((e) => e.name === name && Object.entries(match).every(([k, v]) => e.payload[k] === v)) ?? null);
    await heard(buyerEvents, 'payment.updated', { attemptId: pay.id, status: 'SUCCEEDED' });
    await heard(buyerEvents, 'order.updated', { orderId: order.id, status: 'PAID' });
    await heard(sellerEvents, 'order.updated', { orderId: order.id, status: 'PAID' });

    const doc = await openApiDocument(app);
    const mine = (await as(app, buyer).get('/api/v1/payments?role=buyer').expect(200)).body;
    expectConforms(doc, 'PaymentPage', mine);
    expect(mine.items).toHaveLength(1);
    expect(mine.items[0]).toMatchObject({ id: pay.id, channel: 'MIXX', channelName: 'Mixx by Yas', kind: 'PUSH', status: 'SUCCEEDED', amountTzs: 21000,
      msisdn: '255714123456', receipt: data.paymentRefNno, billReference: order.bill.reference, orderStatus: 'PAID' });
    expect((await as(app, buyer).get(`/api/v1/payments?role=buyer&status=FAILED&orderId=${order.id}`).expect(200)).body.items).toEqual([]);
    const received = (await as(app, seller).get('/api/v1/payments?role=seller').expect(200)).body;
    expectConforms(doc, 'PaymentPage', received);
    expect(received.items[0]).toMatchObject({ id: pay.id, msisdn: null, buyer: { id: buyer.id } });
    expect((await as(app, buyer).get('/api/v1/payments?role=seller').expect(403)).body.error.code).toBe('NOT_A_SELLER');
    expect((await as(app, buyer).get('/api/v1/payments?role=buyer&status=NOPE').expect(400)).body.error.code).toBe('INVALID_FILTER');
  });

  it('a push the gateway did not answer is waited for, not failed, so no second prompt can double charge; its callback pays', async () => {
    const { buyer, order, gatewayRef } = await orderFor();
    gw.queue('/bills/push-request-other-fsp', { status: 504, body: 'Gateway timeout' });
    const pay = (await as(app, buyer).post(`/api/v1/orders/${order.id}/payments`).send({ channel: 'MIXX' }).expect(201)).body;
    expect(pay).toMatchObject({ status: 'SENT', message: expect.stringContaining('PIN prompt') });
    expect((await as(app, buyer).post(`/api/v1/orders/${order.id}/payments`).send({ channel: 'MPESA' }).expect(409)).body.error.code).toBe('PAYMENT_IN_PROGRESS');
    const cb = gatewayCallback(success(order, gatewayRef));
    await callback(cb.packet, cb.signature).expect(200);
    expect((await as(app, buyer).get(`/api/v1/payments/${pay.id}`).expect(200)).body).toMatchObject({ status: 'SUCCEEDED', orderStatus: 'PAID' });
  });

  it('a card page left for another channel and paid anyway is found by the sweep', async () => {
    const { buyer, order, gatewayRef } = await orderFor();
    const card = (await as(app, buyer).post(`/api/v1/orders/${order.id}/payments`).send({ channel: 'CARD' }).expect(201)).body;
    await backdate(`UPDATE payment_attempts SET created_at = now() - interval '2 minutes' WHERE id = $1`, [card.id]);
    await as(app, buyer).post(`/api/v1/orders/${order.id}/payments`).send({ channel: 'MIXX' }).expect(201);
    expect((await as(app, buyer).get(`/api/v1/payments/${card.id}`).expect(200)).body.status).toBe('SUPERSEDED');
    gw.pay(gatewayRef);
    await app.get(PaymentEngine, { strict: false }).sweepAttempts(500);
    expect((await as(app, buyer).get(`/api/v1/payments/${card.id}`).expect(200)).body).toMatchObject({ status: 'SUCCEEDED', orderStatus: 'PAID' });
  });

  it('payment settings (Schema §33): a callback from an address not allowed is listed for the portal; allowed there, it is accepted', async () => {
    const root = await adminSession(app, 'SUPER_ADMIN');
    const portal = () => request(app.getHttpServer()).get('/api/v1/admin/payment-settings').set('Authorization', `Bearer ${root.accessToken}`);
    const put = (body: object) => request(app.getHttpServer()).put('/api/v1/admin/payment-settings')
      .set('Authorization', `Bearer ${root.accessToken}`).send(body);
    await request(app.getHttpServer()).get('/api/v1/admin/payment-settings').set('Authorization', `Bearer ${admin.accessToken}`).expect(403);
    const before = (await portal().expect(200)).body;
    expect(before).toMatchObject({ provider: 'jamii', portal: { callbackAllowedIps: [], gatewayTimeoutMs: null, pushWaitSeconds: null },
      serverDefaults: { callbackAllowedIps: ['127.0.0.1', '::1'], gatewayTimeoutMs: 15000, pushWaitSeconds: 180 } });
    expectConforms(await openApiDocument(app), 'AdminPaymentSettings', before);

    // The portal's list replaces the server's: the stand-in's address is no longer allowed.
    await put({ callbackAllowedIps: ['not-an-ip'], note: 'typo' }).expect(400);
    await put({ callbackAllowedIps: ['10.9.9.9'], note: 'no note' }).expect(200);
    const { order, gatewayRef } = await orderFor();
    const cb = gatewayCallback(success(order, gatewayRef));
    expect((await callback(cb.packet, cb.signature).expect(401)).body).toEqual({ success: false, error: 'invalid_signature' });
    const refused = (await portal().expect(200)).body;
    expect(refused.refusedCallbackSources[0]).toMatchObject({ ip: expect.stringMatching(/^(127\.0\.0\.1|::1)$/), at: expect.any(String) });

    // Allowed in the portal (with a longer prompt wait): the same callback now pays the order.
    const changed = (await put({ callbackAllowedIps: ['127.0.0.1', '::1'], gatewayTimeoutMs: 30000, pushWaitSeconds: 240, note: 'the gateway’s address' })
      .expect(200)).body;
    expect(changed).toMatchObject({ effective: { callbackAllowedIps: ['127.0.0.1', '::1'], gatewayTimeoutMs: 30000, pushWaitSeconds: 240 },
      updatedByName: expect.any(String), updatedAt: expect.any(String) });
    expect((await callback(cb.packet, cb.signature).expect(200)).body).toEqual({ success: true, status: 'processed' });
    await put({ callbackAllowedIps: [], gatewayTimeoutMs: null, pushWaitSeconds: null, note: 'back to the server' }).expect(200);
  });

  it('a failure callback fails the attempt; a refused push shows the gateway’s words', async () => {
    const { buyer, order, gatewayRef } = await orderFor();
    const refused = (await as(app, buyer).post(`/api/v1/orders/${order.id}/payments`).send({ channel: 'AIRTEL', msisdn: phone(0) }).expect(201)).body;
    expect(refused).toMatchObject({ status: 'FAILED', message: 'Invalid MSISDN format' });
    const pay = (await as(app, buyer).post(`/api/v1/orders/${order.id}/payments`).send({ channel: 'MPESA' }).expect(201)).body;
    const cb = gatewayCallback(success(order, gatewayRef, { resultCode: 1, resultMessage: 'Insufficient balance' }));
    // A non-zero result code is a failure (integration §4.6)
    expect((await callback(cb.packet, cb.signature).expect(200)).body.status).toBe('processed');
    expect((await as(app, buyer).get(`/api/v1/payments/${pay.id}`).expect(200)).body.status).toBe('FAILED');
    expect((await as(app, buyer).get(`/api/v1/orders/${order.id}`).expect(200)).body.status).toBe('AWAITING_PAYMENT');
  });

  it('refuses forged, replayed, unsigned and broken callbacks before they reach the database (SP-01, SP-02)', async () => {
    const { buyer, order, gatewayRef } = await orderFor();
    const data = success(order, gatewayRef);
    const forged = gatewayCallback(data, { secret: 'someone-who-has-our-public-key-only-000' });
    expect((await callback(forged.packet, forged.signature).expect(401)).body).toEqual({ success: false, error: 'invalid_signature' });
    const old = gatewayCallback(data, { timestamp: Math.floor(Date.now() / 1000) - 600 });
    expect((await callback(old.packet, old.signature).expect(409)).body).toEqual({ success: false, error: 'replay_detected' });
    const ok = gatewayCallback(data);
    expect((await callback(ok.packet).expect(401)).body.error).toBe('invalid_signature');
    expect((await callback({ ...ok.packet, hmac: Buffer.alloc(32).toString('base64') }, ok.signature).expect(400)).body.error).toBe('decryption_failed');
    expect((await callback({ hello: 'world' }, ok.signature).expect(422)).body.error).toBe('validation_failed');
    // None of them paid anything
    expect((await as(app, buyer).get(`/api/v1/orders/${order.id}`).expect(200)).body.status).toBe('AWAITING_PAYMENT');
  });

  it('holds a payment of the wrong amount or to the wrong merchant; the portal resolves it (SP-05, SP-19); an unknown bill is 404', async () => {
    const { buyer, order, gatewayRef } = await orderFor();
    const short = gatewayCallback(success(order, gatewayRef, { amount: 20000 }));
    expect((await callback(short.packet, short.signature).expect(200)).body.status).toBe('processed');
    const other = gatewayCallback(success(order, gatewayRef, { merchantCode: '00000000' }));
    await callback(other.packet, other.signature).expect(200);
    expect((await as(app, buyer).get(`/api/v1/orders/${order.id}`).expect(200)).body.status).toBe('AWAITING_PAYMENT');

    const held = (await request(app.getHttpServer()).get('/api/v1/admin/payments?status=HELD').set('Authorization', `Bearer ${admin.accessToken}`).expect(200)).body;
    const mine = held.items.filter((p: { orderId: string }) => p.orderId === order.id);
    expect(mine.map((p: { heldReason: string }) => p.heldReason).sort()).toEqual(['AMOUNT_MISMATCH', 'MERCHANT_MISMATCH']);
    const amountOne = mine.find((p: { heldReason: string }) => p.heldReason === 'AMOUNT_MISMATCH');
    const resolved = (await request(app.getHttpServer()).post(`/api/v1/admin/payments/${amountOne.attemptId}/resolve`)
      .set('Authorization', `Bearer ${admin.accessToken}`).send({ succeeded: true, note: 'Gateway statement shows 21,000 received' }).expect(200)).body;
    expect(resolved).toMatchObject({ status: 'SUCCEEDED', orderStatus: 'PAID' });

    const unknown = gatewayCallback({ ...success(order, gatewayRef), requestRefNo: 'KDL-999999999', requestBillNo: 'KDL-999999999', jamiiSrvBillRef: 'JLNOPE' });
    expect((await callback(unknown.packet, unknown.signature).expect(404)).body).toEqual({ success: false, error: 'payment_not_found' });
    const unmatched = (await request(app.getHttpServer()).get('/api/v1/admin/payment-results?processing=UNMATCHED')
      .set('Authorization', `Bearer ${admin.accessToken}`).expect(200)).body;
    expect(unmatched.items[0]).toMatchObject({ billReference: 'KDL-999999999', processing: 'UNMATCHED' });
  });

  it('card (G4) has no callback: paid on the card page, settled by G5 when the app checks', async () => {
    const { buyer, order, gatewayRef } = await orderFor();
    const card = (await as(app, buyer).post(`/api/v1/orders/${order.id}/payments`).send({ channel: 'CARD' }).expect(201)).body;
    expect(card).toMatchObject({ status: 'SENT', redirectUrl: `https://card.example.test/pay/${gatewayRef}` });
    expect(String(gw.received.findLast((r) => r.path === '/ecom/payments/card_network')!.body.eco_returnUrl).endsWith(`/api/v1/pay/return?a=${card.id}`)).toBe(true);
    expect((await as(app, buyer).post(`/api/v1/payments/${card.id}/check`).expect(200)).body.status).toBe('SENT');
    gw.pay(gatewayRef);
    expect((await as(app, buyer).post(`/api/v1/payments/${card.id}/check`).expect(200)).body).toMatchObject({ status: 'SUCCEEDED', orderStatus: 'PAID' });
  });
});
