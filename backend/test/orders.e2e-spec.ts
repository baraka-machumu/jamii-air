// Kidili K6 end to end on the fake provider (design §15): the cart with its flags, checkout and the
// bill, a push payment settled by the fake's callback with the live events arriving on the socket,
// a failed push and a refused one, a seller and an agent through the whole delivery with location
// and the handover code (wrong codes, the lock), receipt, a card payment through the test page and
// /payments/:id/check, cancelling, a problem and the portal deciding it, and who may see what.
// Every response is checked against its OpenAPI schema.
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import {
  adminSession, approvedSeller, as, createApp, expectConforms, listProduct, openApiDocument, phone, registerUser, type TestUser, waitFor,
} from './support.js';

process.env.PAYMENTS_PROVIDER = 'fake';
process.env.FAKE_PAYMENT_DELAY_MS = '100';

describe('Cart, orders, payments and delivery (e2e, fake provider)', () => {
  let app: INestApplication<App>;
  let base: string;
  let doc: Awaited<ReturnType<typeof openApiDocument>>;
  let admin: { id: string; accessToken: string };
  const sockets: Socket[] = [];

  /** A socket for the user that keeps every event it receives. */
  async function listen(user: TestUser): Promise<{ events: { name: string; payload: Record<string, unknown> }[] }> {
    const socket = io(base, { path: '/api/v1/socket', transports: ['websocket'], auth: { token: user.accessToken }, reconnection: false, forceNew: true });
    sockets.push(socket);
    const events: { name: string; payload: Record<string, unknown> }[] = [];
    socket.onAny((name: string, payload: Record<string, unknown>) => events.push({ name, payload }));
    await new Promise<void>((resolve, reject) => {
      socket.on('connect', () => setTimeout(resolve, 150));
      socket.on('connect_error', reject);
    });
    return { events };
  }

  const asAdmin = (method: 'get' | 'post', url: string) => request(app.getHttpServer())[method](url).set('Authorization', `Bearer ${admin.accessToken}`);

  /** Polls the attempt until it leaves SENT / PENDING_CONFIRMATION. */
  const settled = (user: TestUser, attemptId: string) => waitFor(async () => {
    const p = (await as(app, user).get(`/api/v1/payments/${attemptId}`).expect(200)).body;
    return ['SENT', 'PENDING_CONFIRMATION', 'CREATED'].includes(p.status) ? null : p;
  });

  beforeAll(async () => {
    app = await createApp();
    await app.listen(0);
    base = `http://127.0.0.1:${((app.getHttpServer() as unknown as Server).address() as AddressInfo).port}`;
    doc = await openApiDocument(app);
    admin = await adminSession(app, 'MODERATOR');
  });

  afterAll(async () => {
    for (const s of sockets) s.disconnect();
    await app.close();
  });

  it('cart, checkout, push payment with live events, delivery by an agent with location and the handover code, receipt', async () => {
    const seller = await approvedSeller(app, admin, { deliveryFeeTzs: 3000 });
    const [buyer, agent, stranger] = [await registerUser(app, 'buyer'), await registerUser(app, 'agent'), await registerUser(app, 'other')];
    const dress = await listProduct(app, seller, { priceTzs: 20000, options: [{ label: 'S', stock: 3 }, { label: 'M', stock: 1 }] });
    const [s, m] = dress.optionIds;

    // ── Cart ──
    expect((await as(app, buyer).get('/api/v1/cart').expect(200)).body).toEqual({ shops: [], lineCount: 0 });
    expectConforms(doc, 'CartItemState', (await as(app, buyer).put(`/api/v1/cart/items/${s}`).send({ quantity: 2 }).expect(200)).body);
    expect((await as(app, seller).put(`/api/v1/cart/items/${s}`).send({ quantity: 1 }).expect(400)).body.error.code).toBe('OWN_PRODUCT');
    expect((await as(app, buyer).put(`/api/v1/cart/items/${m}`).send({ quantity: 2 }).expect(409)).body.error.code).toBe('NOT_ENOUGH_STOCK');
    await as(app, buyer).put(`/api/v1/cart/items/${m}`).send({ quantity: 1 }).expect(200);
    await as(app, buyer).delete(`/api/v1/cart/items/${m}`).expect(200);
    const cart = (await as(app, buyer).get('/api/v1/cart').expect(200)).body;
    expectConforms(doc, 'Cart', cart);
    expect(cart.shops[0]).toMatchObject({ sellerId: seller.id, deliveryFeeTzs: 3000, itemsTzs: 40000, lineCount: 1, canCheckout: true });
    expect(cart.shops[0].lines[0]).toMatchObject({ optionId: s, quantity: 2, priceTzs: 20000, flags: [] });

    // ── Checkout: the order, the stock held, the bill ready (the fake answers at once) ──
    const checkout = { sellerId: seller.id, fulfilment: 'DELIVERY', address: { text: 'Mtaa wa Uhuru 12, Kariakoo', region: 'Dar es Salaam', lat: -6.8161, lng: 39.2803 },
      phone: phone(6), note: 'Call when near' };
    const msisdn = `255${checkout.phone.slice(1)}`;
    expect((await as(app, buyer).post('/api/v1/checkout').send({ ...checkout, phone: '12345' }).expect(400)).body.error.code).toBe('CHECKOUT_INVALID');
    const order = (await as(app, buyer).post('/api/v1/checkout').set('Idempotency-Key', `co-${buyer.id}`).send(checkout).expect(201)).body;
    expectConforms(doc, 'Order', order);
    expect(order).toMatchObject({ myRole: 'BUYER', status: 'AWAITING_PAYMENT', totalTzs: 43000, deliveryTzs: 3000, phone: `+${msisdn}`,
      bill: { status: 'ISSUED', reference: `KDL-${order.number}`, amountTzs: 43000 } });
    expect(order.bill.qrPayload).toContain('KIDILI-FAKE-QR');
    expect((await as(app, buyer).post('/api/v1/checkout').set('Idempotency-Key', `co-${buyer.id}`).send(checkout).expect(201)).body.id).toBe(order.id);
    await as(app, stranger).get(`/api/v1/orders/${order.id}`).expect(404);

    const channels = (await as(app, buyer).get('/api/v1/payments/channels').expect(200)).body;
    expectConforms(doc, 'PaymentChannels', channels);
    expect(channels.testMode).toBe(true);
    expect(channels.channels.map((c: { code: string }) => c.code)).toEqual(expect.arrayContaining(['MPESA', 'CARD', 'QR']));

    // ── Pay by M-Pesa push; the fake calls back; the live events arrive ──
    const live = await listen(buyer);
    const sellerLive = await listen(seller);
    const pay = (await as(app, buyer).post(`/api/v1/orders/${order.id}/payments`).set('Idempotency-Key', `pay-${order.id}`)
      .send({ channel: 'MPESA' }).expect(201)).body;
    expectConforms(doc, 'Payment', pay);
    expect(pay).toMatchObject({ status: 'SENT', channel: 'MPESA', msisdn, amountTzs: 43000 });
    expect((await as(app, buyer).post(`/api/v1/orders/${order.id}/payments`).set('Idempotency-Key', `pay-${order.id}`)
      .send({ channel: 'MPESA' }).expect(201)).body.id).toBe(pay.id); // a repeat prompts no one again
    expect((await settled(buyer, pay.id)).status).toBe('SUCCEEDED');
    await waitFor(async () => live.events.some((e) => e.name === 'order.updated' && e.payload.status === 'PAID'));
    expect(live.events.some((e) => e.name === 'payment.updated' && e.payload.attemptId === pay.id && e.payload.status === 'SUCCEEDED')).toBe(true);
    expect(sellerLive.events.some((e) => e.name === 'order.updated' && e.payload.orderId === order.id)).toBe(true);
    expect(JSON.stringify(live.events)).not.toContain('Uhuru'); // no address, phone or items in events (SP-14)

    const paid = (await as(app, buyer).get(`/api/v1/orders/${order.id}`).expect(200)).body;
    expect(paid).toMatchObject({ status: 'PAID', handoverAvailable: true, bill: { status: 'PAID' } });
    expect((await as(app, buyer).get('/api/v1/cart').expect(200)).body.lineCount).toBe(0); // the paid lines left the cart
    expect((await as(app, buyer).post(`/api/v1/orders/${order.id}/payments`).send({ channel: 'MPESA' }).expect(409)).body.error.code)
      .toBe('ALREADY_PAID');
    const code = (await as(app, buyer).get(`/api/v1/orders/${order.id}/handover-code`).expect(200)).body;
    expectConforms(doc, 'HandoverCode', code);
    expect(code.code).toMatch(/^\d{4}$/);
    await as(app, seller).get(`/api/v1/orders/${order.id}/handover-code`).expect(404);

    // The seller's list; the buyer's catch-up after a reconnect
    const shopOrders = (await as(app, seller).get('/api/v1/orders?role=seller&status=PAID').expect(200)).body;
    expectConforms(doc, 'OrderPage', shopOrders);
    expect(shopOrders.items[0]).toMatchObject({ id: order.id, status: 'PAID', buyer: { id: buyer.id } });
    const events = (await as(app, buyer).get(`/api/v1/orders/${order.id}/events?after=0`).expect(200)).body;
    expectConforms(doc, 'OrderEvents', events);
    expect(events.items.map((e: { status: string }) => e.status)).toEqual(expect.arrayContaining(['AWAITING_PAYMENT', 'PAID']));
    const lastSeq = events.items.at(-1).seq;
    expect((await as(app, buyer).get(`/api/v1/orders/${order.id}/events?after=${lastSeq}`).expect(200)).body.items).toEqual([]);

    // ── The agent: invited, accepts, assigned ──
    const agentLive = await listen(agent);
    expectConforms(doc, 'InvitedAgent', (await as(app, seller).post('/api/v1/me/shop/agents').send({ username: agent.username }).expect(201)).body);
    await waitFor(async () => agentLive.events.some((e) => e.name === 'agent.invite'));
    const invites = (await as(app, agent).get('/api/v1/me/agent-invites').expect(200)).body;
    expectConforms(doc, 'AgentShops', invites);
    expect(invites.items[0]).toMatchObject({ sellerId: seller.id, status: 'INVITED' });
    await as(app, agent).post(`/api/v1/me/agent-invites/${seller.id}/accept`).expect(200);
    expectConforms(doc, 'ShopAgents', (await as(app, seller).get('/api/v1/me/shop/agents').expect(200)).body);
    await as(app, seller).post(`/api/v1/orders/${order.id}/assign`).send({ agentId: agent.id, self: true }).expect(400);
    const assigned = (await as(app, seller).post(`/api/v1/orders/${order.id}/assign`).send({ agentId: agent.id }).expect(200)).body;
    expect(assigned.delivery).toMatchObject({ status: 'ASSIGNED', agent: { id: agent.id }, agentIsSeller: false });

    const mine = (await as(app, agent).get('/api/v1/me/deliveries').expect(200)).body;
    expectConforms(doc, 'MyDeliveries', mine);
    expect(mine.items[0]).toMatchObject({ orderId: order.id, deliveryStatus: 'ASSIGNED', phone: `+${msisdn}` });
    await as(app, stranger).post(`/api/v1/deliveries/${order.id}/collected`).expect(404);

    // ── Collected, on the way, location, handover ──
    expect((await as(app, agent).post(`/api/v1/deliveries/${order.id}/collected`).expect(200)).body.status).toBe('SENT');
    await as(app, agent).post(`/api/v1/deliveries/${order.id}/start`).expect(200);
    const now = new Date().toISOString();
    const kept = (await as(app, agent).post(`/api/v1/deliveries/${order.id}/locations`).send({ points: [
      { at: now, lat: -6.80, lng: 39.27, accuracyM: 15 },
      { at: new Date(Date.now() - 10 * 60_000).toISOString(), lat: -6.79, lng: 39.26, accuracyM: 10 }, // too old: dropped
      { at: now, lat: -6.80, lng: 39.27, accuracyM: 900 }, // too inaccurate: dropped
    ] }).expect(200)).body;
    expect(kept).toEqual({ kept: 1 });
    await waitFor(async () => live.events.some((e) => e.name === 'delivery.location'));
    const where = (await as(app, buyer).get(`/api/v1/orders/${order.id}/location`).expect(200)).body;
    expectConforms(doc, 'DeliveryLocation', where);
    expect(where).toMatchObject({ deliveryStatus: 'ON_THE_WAY', lat: -6.8, lng: 39.27, accuracyM: 15 });
    expect(where.distanceM).toBeGreaterThan(1000);
    expect(where.distanceM).toBeLessThan(3000);
    await as(app, stranger).get(`/api/v1/orders/${order.id}/location`).expect(404);
    await as(app, agent).get(`/api/v1/orders/${order.id}/location`).expect(404); // the buyer and the seller only (SP-15)

    const wrong = code.code === '0000' ? '1111' : '0000';
    const miss = (await as(app, agent).post(`/api/v1/deliveries/${order.id}/handover`).send({ code: wrong }).expect(200)).body;
    expectConforms(doc, 'HandoverResult', miss);
    expect(miss).toEqual({ result: 'WRONG_CODE', triesLeft: 4 });
    expect((await as(app, agent).post(`/api/v1/deliveries/${order.id}/handover`).send({ code: code.code }).expect(200)).body)
      .toEqual({ result: 'DELIVERED', triesLeft: null });
    expect((await as(app, buyer).get(`/api/v1/orders/${order.id}`).expect(200)).body).toMatchObject({ status: 'DELIVERED', handoverAvailable: false });
    await as(app, buyer).get(`/api/v1/orders/${order.id}/handover-code`).expect(404); // erased at delivery

    // ── Received; Activity carries the order ──
    expect((await as(app, buyer).post(`/api/v1/orders/${order.id}/received`).expect(200)).body.status).toBe('COMPLETED');
    const activity = (await as(app, seller).get('/api/v1/notifications').expect(200)).body;
    expectConforms(doc, 'NotificationPage', activity);
    expect(activity.items.find((n: { type: string }) => n.type === 'ORDER_PAID')).toMatchObject({ orderId: order.id, orderNumber: order.number });
  });

  it('the seller sees an order as it is placed; receipts for buyer and seller; the day’s sales (K6 P8)', async () => {
    const seller = await approvedSeller(app, admin, { deliveryFeeTzs: 2000 });
    const [buyer, stranger] = [await registerUser(app, 'buyer'), await registerUser(app, 'other')];
    const shirt = await listProduct(app, seller, { priceTzs: 15000, options: [{ label: 'One size', stock: 5 }] });
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Dar_es_Salaam' }).format(new Date());
    const sellerLive = await listen(seller);

    await as(app, buyer).put(`/api/v1/cart/items/${shirt.optionIds[0]}`).send({ quantity: 2 }).expect(200);
    const order = (await as(app, buyer).post('/api/v1/checkout')
      .send({ sellerId: seller.id, fulfilment: 'DELIVERY', address: { text: 'Sinza Mori, Plot 4' }, phone: phone(7) }).expect(201)).body;
    await waitFor(async () => sellerLive.events.some((e) => e.name === 'order.updated' && e.payload.orderId === order.id
      && e.payload.status === 'AWAITING_PAYMENT'));
    const waiting = (await as(app, seller).get(`/api/v1/orders?role=seller&from=${today}&to=${today}`).expect(200)).body;
    expectConforms(doc, 'OrderPage', waiting);
    expect(waiting.items[0]).toMatchObject({ id: order.id, status: 'AWAITING_PAYMENT', paidAt: null, paidChannel: null,
      buyer: { id: buyer.id, username: buyer.username } });
    expect((await as(app, seller).get('/api/v1/orders?role=seller&from=2020-01-01&to=2020-01-02').expect(200)).body.items).toEqual([]);
    await as(app, seller).get('/api/v1/orders?role=seller&from=12-01-2026').expect(400);

    // No receipt before it is paid.
    expect((await as(app, buyer).post(`/api/v1/orders/${order.id}/receipt-link`).send({}).expect(409)).body.error.code).toBe('RECEIPT_NOT_AVAILABLE');
    const pay = (await as(app, buyer).post(`/api/v1/orders/${order.id}/payments`).send({ channel: 'MIXX' }).expect(201)).body;
    expect((await settled(buyer, pay.id)).status).toBe('SUCCEEDED');
    const paidRow = (await as(app, seller).get('/api/v1/orders?role=seller').expect(200)).body.items[0];
    expect(paidRow).toMatchObject({ id: order.id, status: 'PAID', paidChannel: 'MIXX', paidChannelName: 'Mixx by Yas' });

    // Receipts: a link each for the buyer and the seller, opened without a token; nobody else.
    const link = (await as(app, buyer).post(`/api/v1/orders/${order.id}/receipt-link`).send({ lang: 'sw' }).expect(200)).body;
    expectConforms(doc, 'ReceiptLink', link);
    expect(link.path).toMatch(/^\/api\/v1\/receipts\/[\w-]+\.[\w-]+$/);
    const file = await request(app.getHttpServer()).get(link.path).buffer(true).parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    }).expect(200);
    expect(file.headers['content-type']).toContain('application/pdf');
    expect(file.headers['content-disposition']).toBe(`attachment; filename="Kidili-receipt-${order.number}.pdf"`);
    expect((file.body as Buffer).subarray(0, 8).toString('latin1')).toBe('%PDF-1.4');
    await as(app, seller).post(`/api/v1/orders/${order.id}/receipt-link`).send({ lang: 'en' }).expect(200);
    await as(app, stranger).post(`/api/v1/orders/${order.id}/receipt-link`).send({}).expect(404);
    await as(app, buyer).post(`/api/v1/orders/${order.id}/receipt-link`).send({ lang: 'fr' }).expect(400);
    const forged = `${link.path.slice(0, -3)}${link.path.endsWith('AAA') ? 'BBB' : 'AAA'}`;
    expect((await request(app.getHttpServer()).get(forged).expect(404)).text).toContain('expired');

    // The day's sales.
    const sales = (await as(app, seller).get(`/api/v1/me/sales?from=${today}&to=${today}`).expect(200)).body;
    expectConforms(doc, 'Sales', sales);
    expect(sales.days).toHaveLength(1);
    expect(sales.totals).toEqual({ ordersPlaced: 1, ordersPaid: 1, payments: 1, receivedTzs: 32000, ordersCancelled: 0, ordersDelivered: 0 });
    expect(sales.days[0]).toMatchObject({ day: today, receivedTzs: 32000 });
    expect((await as(app, buyer).get(`/api/v1/me/sales?from=${today}&to=${today}`).expect(403)).body.error.code).toBe('NOT_A_SELLER');
    await as(app, seller).get(`/api/v1/me/sales?from=${today}`).expect(400);
    await as(app, seller).get('/api/v1/me/sales?from=2026-01-01&to=2026-12-01').expect(400);
  });

  it('a failed push keeps the cart; a refused one says why; a card paid on the test page is found by check; pick-up with the code at the shop', async () => {
    const seller = await approvedSeller(app, admin, { offersPickup: true });
    const buyer = await registerUser(app, 'buyer');
    const bag = await listProduct(app, seller, { priceTzs: 15000, options: [{ label: 'Red', stock: 5 }], pickupAllowed: true });
    await as(app, buyer).put(`/api/v1/cart/items/${bag.optionIds[0]}`).send({ quantity: 1 }).expect(200);
    const order = (await as(app, buyer).post('/api/v1/checkout').send({ sellerId: seller.id, fulfilment: 'PICKUP', phone: phone(1) }).expect(201)).body;
    expect(order).toMatchObject({ fulfilment: 'PICKUP', totalTzs: 15000, address: null });

    // Test number …0001: the fake calls back FAILED; the cart is kept (BR-SH-09)
    const failed = (await as(app, buyer).post(`/api/v1/orders/${order.id}/payments`).send({ channel: 'AIRTEL' }).expect(201)).body;
    expect((await settled(buyer, failed.id)).status).toBe('FAILED');
    expect((await as(app, buyer).get('/api/v1/cart').expect(200)).body.lineCount).toBe(1);

    // Test number …0000: refused at once with the gateway's words
    const refused = (await as(app, buyer).post(`/api/v1/orders/${order.id}/payments`).send({ channel: 'MPESA', msisdn: phone(0) }).expect(201)).body;
    expect(refused).toMatchObject({ status: 'FAILED', message: 'Invalid MSISDN format' });
    expect((await as(app, buyer).post(`/api/v1/orders/${order.id}/payments`).send({ channel: 'MPESA', msisdn: '12' }).expect(400)).body.error.code)
      .toBe('MSISDN_INVALID');

    // Card: the test page, the return page, then check
    const card = (await as(app, buyer).post(`/api/v1/orders/${order.id}/payments`).send({ channel: 'CARD' }).expect(201)).body;
    expect(card).toMatchObject({ status: 'SENT', channel: 'CARD' });
    const pageUrl = new URL(card.redirectUrl as string);
    expect(pageUrl.pathname).toMatch(/^\/api\/v1\/pay\/fake\//);
    expect((await as(app, buyer).post(`/api/v1/payments/${card.id}/check`).expect(200)).body.status).toBe('SENT'); // not paid yet
    const back = await request(app.getHttpServer()).get(`${pageUrl.pathname}/paid${pageUrl.search}`).expect(302);
    const ret = await request(app.getHttpServer()).get(new URL(back.headers.location as string).pathname + new URL(back.headers.location as string).search).expect(200);
    expect(ret.headers['referrer-policy']).toBe('no-referrer');
    expect(ret.text).toContain(`jamiiair://pay/${card.id}`);
    expect((await request(app.getHttpServer()).get('/api/v1/pay/return?a=<script>').expect(200)).text).not.toContain('<script>'); // SP-17
    expect((await as(app, buyer).post(`/api/v1/payments/${card.id}/check`).expect(200)).body).toMatchObject({ status: 'SUCCEEDED', orderStatus: 'PAID' });

    // Pick-up: ready, then the seller types the buyer's code
    expect((await as(app, seller).post(`/api/v1/orders/${order.id}/ready`).expect(200)).body.status).toBe('READY_FOR_PICKUP');
    const { code } = (await as(app, buyer).get(`/api/v1/orders/${order.id}/handover-code`).expect(200)).body;
    expect((await as(app, seller).post(`/api/v1/deliveries/${order.id}/handover`).send({ code }).expect(200)).body.result).toBe('DELIVERED');
  });

  it('cancelling unpaid, the seller cancelling a paid order (refund owed), a problem, the portal, and five wrong codes', async () => {
    const seller = await approvedSeller(app, admin);
    const [buyer, agent] = [await registerUser(app, 'buyer'), await registerUser(app, 'agent')];
    const shoe = await listProduct(app, seller, { priceTzs: 30000, options: [{ label: '42', stock: 4 }] });
    const place = async () => {
      await as(app, buyer).put(`/api/v1/cart/items/${shoe.optionIds[0]}`).send({ quantity: 1 }).expect(200);
      return (await as(app, buyer).post('/api/v1/checkout')
        .send({ sellerId: seller.id, fulfilment: 'DELIVERY', address: { text: 'Plot 4, Sinza' }, phone: phone(6) }).expect(201)).body;
    };
    const payNow = async (orderId: string) => {
      const p = (await as(app, buyer).post(`/api/v1/orders/${orderId}/payments`).send({ channel: 'MPESA' }).expect(201)).body;
      expect((await settled(buyer, p.id)).status).toBe('SUCCEEDED');
    };

    // Unpaid: the buyer cancels
    const first = await place();
    expect((await as(app, buyer).post(`/api/v1/orders/${first.id}/cancel`).expect(200)).body).toMatchObject({ status: 'CANCELLED', cancelledBy: 'BUYER' });

    // Paid, then the seller cancels: refund owed; the portal records the refund
    const second = await place();
    await payNow(second.id);
    const cancelled = (await as(app, seller).post(`/api/v1/orders/${second.id}/seller-cancel`).send({ reason: 'Out of stock after all' }).expect(200)).body;
    expect(cancelled).toMatchObject({ status: 'CANCELLED', flags: ['REFUND_OWED'] });
    const owed = (await asAdmin('get', '/api/v1/admin/orders?flag=REFUND_OWED').expect(200)).body;
    expectConforms(doc, 'AdminOrderPage', owed);
    expect(owed.items.map((o: { orderId: string }) => o.orderId)).toContain(second.id);
    const refunded = (await asAdmin('post', `/api/v1/admin/orders/${second.id}/refund-recorded`).send({ note: 'Lipa receipt 123 seen' }).expect(200)).body;
    expectConforms(doc, 'AdminOrderChange', refunded);
    expect(refunded).toMatchObject({ status: 'REFUNDED', flags: [] });

    // Paid and sent; five wrong codes lock the handover; a problem; the portal decides
    const third = await place();
    await payNow(third.id);
    await as(app, seller).post('/api/v1/me/shop/agents').send({ username: agent.username }).expect(201);
    await as(app, agent).post(`/api/v1/me/agent-invites/${seller.id}/accept`).expect(200);
    await as(app, seller).post(`/api/v1/orders/${third.id}/assign`).send({ agentId: agent.id }).expect(200);
    await as(app, agent).post(`/api/v1/deliveries/${third.id}/collected`).expect(200);
    const { code } = (await as(app, buyer).get(`/api/v1/orders/${third.id}/handover-code`).expect(200)).body;
    const wrong = code === '0000' ? '1111' : '0000';
    for (let i = 0; i < 4; i++) await as(app, agent).post(`/api/v1/deliveries/${third.id}/handover`).send({ code: wrong }).expect(200);
    expect((await as(app, agent).post(`/api/v1/deliveries/${third.id}/handover`).send({ code: wrong }).expect(200)).body.result).toBe('LOCKED');
    expect((await as(app, agent).post(`/api/v1/deliveries/${third.id}/handover`).send({ code }).expect(200)).body.result).toBe('LOCKED');
    expect((await as(app, seller).post(`/api/v1/orders/${third.id}/handover/unlock`).expect(200)).body.flags).not.toContain('HANDOVER_LOCKED');

    const problem = (await as(app, buyer).post(`/api/v1/orders/${third.id}/problem`).send({ details: 'The agent asked for more money' }).expect(200)).body;
    expect(problem.status).toBe('PROBLEM_RAISED');
    const detail = (await asAdmin('get', `/api/v1/admin/orders/${third.id}`).expect(200)).body;
    expectConforms(doc, 'AdminOrder', detail);
    expect(detail.attempts[0]).toMatchObject({ channel: 'MPESA', status: 'SUCCEEDED' });
    expectConforms(doc, 'AdminOrderLocations', (await asAdmin('post', `/api/v1/admin/orders/${third.id}/locations`).expect(200)).body);
    const payments = (await asAdmin('get', '/api/v1/admin/payments?status=SUCCEEDED').expect(200)).body;
    expectConforms(doc, 'AdminPaymentPage', payments);
    const results = (await asAdmin('get', '/api/v1/admin/payment-results').expect(200)).body;
    expectConforms(doc, 'AdminPaymentResultPage', results);
    expect(results.items[0]).toMatchObject({ source: 'CALLBACK', processing: 'APPLIED' });
    const decided = (await asAdmin('post', `/api/v1/admin/orders/${third.id}/problem/decide`).send({ refunded: false, note: 'Agent warned; goods delivered' }).expect(200)).body;
    expect(decided.status).toBe('COMPLETED');
  });
  it('the rest: emptying a shop from the cart, a bill that is not ready yet, declining and removing agents, delivering without the app, couldn’t deliver, the portal unlocking a handover', async () => {
    const seller = await approvedSeller(app, admin);
    const [buyer, agent, other] = [await registerUser(app, 'buyer'), await registerUser(app, 'agent'), await registerUser(app, 'agent')];
    const hat = await listProduct(app, seller, { priceTzs: 10000, options: [{ label: 'One', stock: 10 }] });
    const odd = await listProduct(app, seller, { priceTzs: 19999, options: [{ label: 'One', stock: 10 }], name: 'Odd price' });

    // Empty the shop's group
    await as(app, buyer).put(`/api/v1/cart/items/${hat.optionIds[0]}`).send({ quantity: 1 }).expect(200);
    const cleared = (await as(app, buyer).delete(`/api/v1/cart?sellerId=${seller.id}`).expect(200)).body;
    expectConforms(doc, 'ClearedCart', cleared);
    expect(cleared).toEqual({ removed: 1 });

    // The fake refuses bills ending in 999: the bill stays PENDING ("Getting your payment ready…"); asking again keeps it so
    await as(app, buyer).put(`/api/v1/cart/items/${odd.optionIds[0]}`).send({ quantity: 1 }).expect(200);
    const waiting = (await as(app, buyer).post('/api/v1/checkout').send({ sellerId: seller.id, fulfilment: 'DELIVERY', address: { text: 'Plot 9, Mbezi' },
      phone: phone(6) }).expect(201)).body;
    expect(waiting.bill.status).toBe('PENDING');
    expect((await as(app, buyer).post(`/api/v1/orders/${waiting.id}/payments`).send({ channel: 'MPESA' }).expect(409)).body.error.code).toBe('PAYMENT_NOT_READY');
    expect((await as(app, buyer).post(`/api/v1/orders/${waiting.id}/bill/retry`).expect(200)).body.bill.status).toBe('PENDING');
    await as(app, buyer).post(`/api/v1/orders/${waiting.id}/cancel`).expect(200);
    await as(app, buyer).delete(`/api/v1/cart/items/${odd.optionIds[0]}`).expect(200); // unpaid lines stay in the cart (BR-SH-09)

    // Agents: one declines, one is removed
    await as(app, seller).post('/api/v1/me/shop/agents').send({ username: other.username }).expect(201);
    expectConforms(doc, 'AgentInviteAnswer', (await as(app, other).post(`/api/v1/me/agent-invites/${seller.id}/decline`).expect(200)).body);
    await as(app, seller).post('/api/v1/me/shop/agents').send({ username: agent.username }).expect(201);
    await as(app, agent).post(`/api/v1/me/agent-invites/${seller.id}/accept`).expect(200);

    const paidOrder = async () => {
      await as(app, buyer).put(`/api/v1/cart/items/${hat.optionIds[0]}`).send({ quantity: 1 }).expect(200);
      const o = await as(app, buyer).post('/api/v1/checkout').send({ sellerId: seller.id, fulfilment: 'DELIVERY', address: { text: 'Plot 9, Mbezi' },
        phone: phone(6) });
      expect(o.status, JSON.stringify(o.body)).toBe(201);
      const p = (await as(app, buyer).post(`/api/v1/orders/${o.body.id}/payments`).send({ channel: 'MPESA' }).expect(201)).body;
      expect((await settled(buyer, p.id)).status).toBe('SUCCEEDED');
      return o.body as { id: string };
    };

    // Couldn't deliver: the order waits for the seller
    const a = await paidOrder();
    await as(app, seller).post(`/api/v1/orders/${a.id}/assign`).send({ agentId: agent.id }).expect(200);
    await as(app, agent).post(`/api/v1/deliveries/${a.id}/collected`).expect(200);
    const failed = (await as(app, agent).post(`/api/v1/deliveries/${a.id}/failed`).send({ reason: 'Nobody answered the phone' }).expect(200)).body;
    expect(failed).toMatchObject({ status: 'SENT', delivery: { status: 'FAILED', failReason: 'Nobody answered the phone' } });

    // Removing the agent
    expectConforms(doc, 'RemovedAgent', (await as(app, seller).delete(`/api/v1/me/shop/agents/${agent.id}`).expect(200)).body);

    // The seller delivers without the app; five wrong codes; the portal unlocks; the right code delivers
    const b = await paidOrder();
    expect((await as(app, seller).post(`/api/v1/orders/${b.id}/mark-sent`).expect(200)).body).toMatchObject({ status: 'SENT', delivery: { agentIsSeller: true } });
    const { code } = (await as(app, buyer).get(`/api/v1/orders/${b.id}/handover-code`).expect(200)).body;
    const wrong = code === '0000' ? '1111' : '0000';
    for (let i = 0; i < 5; i++) await as(app, seller).post(`/api/v1/deliveries/${b.id}/handover`).send({ code: wrong }).expect(200);
    const unlocked = (await asAdmin('post', `/api/v1/admin/orders/${b.id}/handover/unlock`).send({ note: 'Buyer confirmed by phone' }).expect(200)).body;
    expectConforms(doc, 'AdminOrderChange', unlocked);
    expect((await as(app, seller).post(`/api/v1/deliveries/${b.id}/handover`).send({ code }).expect(200)).body.result).toBe('DELIVERED');
  });
});
