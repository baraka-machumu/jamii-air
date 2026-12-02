// Increment K, stages K6c–K6f (BRS §8.14, design 11): the cart, orders, payments straight to the
// seller's Lipa account through the Jamii gateway (D-23, D-24), and delivery tracking. Every state
// move and refusal, stock held / taken / released, callbacks applied once, late and double payments,
// held payments, the handover code and its lock, and who may see what (SP-08).
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { inject } from 'vitest';
import {
  backdate, block, createAdmin, createUser, expectJa, one, owner, q, variantsFor, type Row, type TestUser,
} from './helpers.ts';

const BLURHASH = 'LEHV6nWB2yk8pyo0adR*.7kCMdnj';
const SEALED = Buffer.from('01aabbccddeeff00112233445566778899aabbccddeeff', 'hex');
const PHONE = '+255754123456';
const MSISDN = '255754123456';
const ADDRESS = { text: 'Plot 12, Sinza Mori', region: 'Dar es Salaam', landmark: 'Near the church', lat: -6.77, lng: 39.23 };

/** The handover code's HMAC as the API makes it (here a plain hash: the database only compares). */
const codeHash = (code: string) => createHash('sha256').update(`handover:${code}`).digest();
const SEAL = Buffer.from('sealed-code');

interface Shop { id: string; username: string; lipa: string }

async function makeSeller(opts: { fee?: number; pickup?: boolean } = {}): Promise<Shop> {
  const me = await createUser();
  const lipa = String(10_000_000 + randomBytes(4).readUInt32BE() % 90_000_000);
  const idPhoto = (await one(`SELECT * FROM fn_create_upload_intent($1, 'IMAGE', 'SELLER_ID', 'image/jpeg', 2048)`, [me.id])).media_id;
  const sent = await one(`SELECT * FROM fn_submit_seller_application($1, $2, 'FASHION', NULL, 'Arusha', 'MPESA',
      '+255712345678', 'Neema Mollel', $3, '1234', $4, true, $5, NULL, NULL)`,
    [me.id, `Duka ${randomBytes(3).toString('hex')}`, SEALED, idPhoto, lipa]);
  await one(`SELECT * FROM fn_admin_decide_seller_application($1, $2, true, 'Checked the ID')`, [await createAdmin(), sent.application_id]);
  if (opts.fee !== undefined || opts.pickup !== undefined) {
    await q('SELECT * FROM fn_update_seller_settings($1, $2)',
      [me.id, JSON.stringify({ deliveryFeeTzs: opts.fee ?? 0, offersPickup: opts.pickup ?? false })]);
  }
  return { id: me.id, username: me.username, lipa };
}

/** A product on sale with one option; returns its option id. */
async function product(seller: Shop, opts: { price?: number; stock?: number; pickup?: boolean } = {}) {
  const media = (await one(`SELECT * FROM fn_create_upload_intent($1, 'IMAGE', 'PRODUCT', 'image/jpeg', 2048)`, [seller.id])).media_id;
  const made = await one('SELECT * FROM fn_create_product($1, $2, $3, $4, $5, $6, $7, $8, NULL, NULL)',
    [seller.id, 'Kitenge dress', 'FASHION', null, opts.price ?? 20000, opts.pickup ?? true, [media],
      JSON.stringify([{ label: null, stock: opts.stock ?? 3 }])]);
  await one('SELECT * FROM fn_complete_media_processing($1, 1080, 1080, $2, $3)',
    [media, BLURHASH, JSON.stringify(variantsFor(seller.id, media))]);
  const opt = await one('SELECT id FROM product_options WHERE product_id = $1', [made.product_id], owner);
  return { productId: made.product_id as string, optionId: opt.id as string };
}

const setCart = (buyer: string, option: string, quantity: number) =>
  one('SELECT * FROM fn_set_cart_item($1, $2, $3)', [buyer, option, quantity]);
const cart = (buyer: string) => q('SELECT * FROM fn_get_cart($1)', [buyer]);
const place = (buyer: string, seller: string, opts: { fulfilment?: string; address?: unknown; key?: string; phone?: string } = {}) =>
  one('SELECT * FROM fn_place_order($1, $2, $3, $4, $5, NULL, $6, $7)',
    [buyer, seller, opts.fulfilment ?? 'DELIVERY', JSON.stringify(opts.address === undefined ? ADDRESS : opts.address),
      opts.phone ?? PHONE, opts.key ?? null, opts.key ? 'a'.repeat(64) : null]);
const issue = (billId: string) =>
  one(`SELECT * FROM fn_record_bill_issued($1, $2, '000201010212QR', '{"masked":true}')`, [billId, `JL${randomBytes(5).toString('hex')}`]);
const startPay = (buyer: string, order: string, channel = 'MPESA', key: string | null = null) =>
  one('SELECT * FROM fn_start_payment_attempt($1, $2, $3, $4, $5, $6)',
    [buyer, order, channel, channel === 'CARD' || channel === 'QR' ? null : MSISDN, key, key ? 'b'.repeat(64) : null]);
const sent = (attempt: string, seconds = 180) =>
  one(`SELECT * FROM fn_record_attempt_sent($1, 'prov-1', 'Prompt sent', NULL, $2)`, [attempt, seconds]);

interface Result { outcome?: string; amount?: number | null; merchant?: string | null; ref?: string; billRef: string; source?: string; attempt?: string | null; code?: string }
const result = (r: Result, on: pg.Pool | pg.PoolClient = undefined as never) =>
  one('SELECT * FROM fn_apply_payment_result($1, $2, $3, $4, $5, $6, NULL, NULL, NULL, $7, $8, $9, $10, $11)',
    [r.source ?? 'CALLBACK', r.ref ?? `cb-${randomBytes(6).toString('hex')}`, r.billRef, r.outcome ?? 'SUCCESS',
      r.amount === undefined ? null : r.amount, r.merchant === undefined ? null : r.merchant, '196.0.0.1',
      JSON.stringify({ masked: true }), r.attempt ?? null, codeHash(r.code ?? '4821'), SEAL], on);

/** An order_flag[] as node-pg returns it (a custom enum array comes back as '{A,B}'). */
const flagsOf = (v: unknown): string[] => (typeof v === 'string' ? v.replace(/[{}]/g, '').split(',').filter(Boolean) : (v as string[]));

const orderRow = (id: string) => one('SELECT * FROM orders WHERE id = $1', [id], owner);
const optionRow = (id: string) => one('SELECT stock, reserved FROM product_options WHERE id = $1', [id], owner);

/** A buyer with one paid-for-nothing order of `qty` from a fresh shop, bill issued. */
async function placed(opts: { qty?: number; stock?: number; price?: number; fee?: number; fulfilment?: string; pickup?: boolean } = {}) {
  const seller = await makeSeller({ fee: opts.fee ?? 2000, pickup: opts.pickup ?? true });
  const { optionId, productId } = await product(seller, { stock: opts.stock ?? 3, price: opts.price ?? 20000 });
  const buyer = await createUser();
  await setCart(buyer.id, optionId, opts.qty ?? 1);
  const order = await place(buyer.id, seller.id, { fulfilment: opts.fulfilment });
  const bill = await one('SELECT * FROM payment_bills WHERE order_id = $1', [order.order_id], owner);
  await issue(bill.id);
  return { seller, buyer, optionId, productId, orderId: order.order_id as string, number: order.number as string, bill };
}

/** As placed(), then paid by a push whose callback succeeded. */
async function paid(opts: Parameters<typeof placed>[0] = {}) {
  const p = await placed(opts);
  const attempt = await startPay(p.buyer.id, p.orderId);
  await sent(attempt.attempt_id);
  const r = await result({ billRef: p.bill.reference, amount: Number(p.bill.amount_tzs), merchant: p.seller.lipa });
  return { ...p, attemptId: attempt.attempt_id as string, result: r };
}

describe('cart (BR-SH-07, design §4)', () => {
  it('keeps lines per shop with current prices and flags what changed', async () => {
    const seller = await makeSeller({ fee: 3000, pickup: true });
    const a = await product(seller, { price: 10000, stock: 5 });
    const b = await product(seller, { price: 5000, stock: 1, pickup: false });
    const buyer = await createUser();
    await setCart(buyer.id, a.optionId, 2);
    expect(await setCart(buyer.id, b.optionId, 1)).toMatchObject({ quantity: 1, line_count: 2 });

    let [group] = await cart(buyer.id);
    expect(group).toMatchObject({ seller_id: seller.id, delivery_fee_tzs: '3000', pickup_available: false,
      items_tzs: '25000', line_count: 2, can_checkout: true });

    await one(`SELECT * FROM fn_update_product($1, $2, 'Kitenge dress', 'FASHION', NULL, 12000, true, $3, $4)`,
      [seller.id, a.productId, (await q('SELECT media_id FROM product_media WHERE product_id = $1', [a.productId], owner)).map((r) => r.media_id),
        JSON.stringify([{ id: a.optionId, label: null, stock: 1 }])]);
    [group] = await cart(buyer.id);
    const line = group.lines.find((l: Row) => l.optionId === a.optionId);
    expect(line.flags.sort()).toEqual(['NOT_ENOUGH_STOCK', 'PRICE_CHANGED']);
    expect(group.can_checkout).toBe(false);
    await expectJa(place(buyer.id, seller.id), 'JA409', 'CART_CHANGED');

    // Setting the quantity again accepts the new price.
    await setCart(buyer.id, a.optionId, 1);
    [group] = await cart(buyer.id);
    expect(group).toMatchObject({ can_checkout: true, items_tzs: '17000' });
    expect(await one('SELECT * FROM fn_clear_cart_shop($1, $2)', [buyer.id, seller.id])).toEqual({ removed: 2 });
    expect(await cart(buyer.id)).toEqual([]);
  });

  it('refuses your own product, too many, nothing on sale and a full cart', async () => {
    const seller = await makeSeller();
    const { optionId, productId } = await product(seller, { stock: 2 });
    const buyer = await createUser();
    await expectJa(setCart(seller.id, optionId, 1), 'JA400', 'OWN_PRODUCT');
    await expectJa(setCart(buyer.id, optionId, 3), 'JA409', 'NOT_ENOUGH_STOCK');
    await expectJa(setCart(buyer.id, optionId, 100), 'JA400', 'CART_QUANTITY_INVALID');
    await one('SELECT * FROM fn_set_product_paused($1, $2, true)', [seller.id, productId]);
    await expectJa(setCart(buyer.id, optionId, 1), 'JA404', 'PRODUCT_NOT_FOUND');
    await one('SELECT * FROM fn_set_product_paused($1, $2, false)', [seller.id, productId]);
    await setCart(buyer.id, optionId, 1);
    await expectJa(one('SELECT * FROM fn_set_cart_item($1, $2, 1, 1)', [buyer.id, (await product(seller)).optionId]), 'JA409', 'CART_FULL');
    await one('SELECT * FROM fn_set_product_paused($1, $2, true)', [seller.id, productId]);
    expect((await cart(buyer.id))[0].lines[0].flags).toEqual(['NOT_ON_SALE']);
  });
});

describe('fn_place_order (BR-SH-08, design §5.2)', () => {
  it('reserves stock, freezes the items and writes a bill to the seller\'s Lipa code', async () => {
    const seller = await makeSeller({ fee: 2000 });
    const { optionId } = await product(seller, { price: 20000, stock: 3 });
    const buyer = await createUser();
    await setCart(buyer.id, optionId, 2);
    const order = await place(buyer.id, seller.id, { key: 'co-1' });
    expect(Number(order.number)).toBeGreaterThanOrEqual(1001);
    expect(await place(buyer.id, seller.id, { key: 'co-1' })).toMatchObject({ order_id: order.order_id, replayed: true });

    expect(await optionRow(optionId)).toEqual({ stock: 3, reserved: 2 });
    const row = await orderRow(order.order_id);
    expect(row).toMatchObject({ status: 'AWAITING_PAYMENT', items_tzs: '40000', delivery_tzs: '2000', total_tzs: '42000' });
    expect(row.address).toEqual(ADDRESS);
    const bill = await one('SELECT * FROM payment_bills WHERE order_id = $1', [order.order_id], owner);
    expect(bill).toMatchObject({ reference: `KDL-${order.number}`, amount_tzs: '42000', merchant_code: seller.lipa, status: 'PENDING' });
    // The buyer's own hold does not flag their cart.
    expect((await cart(buyer.id))[0].lines[0].flags).toEqual([]);

    const issued = await issue(bill.id);
    expect(issued).toMatchObject({ bill_status: 'ISSUED', order_status: 'AWAITING_PAYMENT', buyer_id: buyer.id });
    expect(Number(issued.seq)).toBeGreaterThan(0);
  });

  it('refuses a bad checkout, an empty cart, your own shop and a shop that cannot take payments', async () => {
    const seller = await makeSeller({ pickup: false });
    const { optionId } = await product(seller);
    const buyer = await createUser();
    await expectJa(place(buyer.id, seller.id), 'JA409', 'CART_EMPTY');
    await setCart(buyer.id, optionId, 1);
    await expectJa(place(seller.id, seller.id), 'JA400', 'OWN_SHOP');
    await expectJa(place(buyer.id, seller.id, { phone: '0754123456' }), 'JA400', 'CHECKOUT_INVALID');
    await expectJa(place(buyer.id, seller.id, { address: { text: 'x' } }), 'JA400', 'CHECKOUT_INVALID');
    await expectJa(place(buyer.id, seller.id, { address: { text: 'Plot 1 Sinza', lat: 100, lng: 39 } }), 'JA400', 'CHECKOUT_INVALID');
    await expectJa(place(buyer.id, seller.id, { fulfilment: 'PICKUP', address: null }), 'JA400', 'PICKUP_NOT_AVAILABLE');
    await block(seller.id, buyer.id);
    await expectJa(place(buyer.id, seller.id), 'JA404', 'SHOP_NOT_FOUND');
    await one('SELECT * FROM fn_unblock_user($1, $2)', [seller.id, buyer.id]);
    await owner.query('UPDATE sellers SET lipa_code = NULL WHERE user_id = $1', [seller.id]);
    await expectJa(place(buyer.id, seller.id), 'JA409', 'SHOP_CANNOT_TAKE_PAYMENT');
  });

  it('a second checkout of the same shop replaces the unpaid one; while a prompt waits, the same checkout returns it', async () => {
    const p = await placed({ stock: 3, qty: 1 });
    const again = await place(p.buyer.id, p.seller.id);
    expect((await orderRow(p.orderId))).toMatchObject({ status: 'CANCELLED', cancel_reason: 'REPLACED' });
    expect(await optionRow(p.optionId)).toEqual({ stock: 3, reserved: 1 });
    const bill = await one('SELECT id FROM payment_bills WHERE order_id = $1', [again.order_id], owner);
    await issue(bill.id);
    await startPay(p.buyer.id, again.order_id);

    // The prompt may still reach the phone: the same checkout gives back that order to pay again.
    expect(await place(p.buyer.id, p.seller.id, { key: randomUUID() }))
      .toMatchObject({ order_id: again.order_id, number: again.number, replayed: true });
    expect(await orderRow(again.order_id)).toMatchObject({ status: 'AWAITING_PAYMENT' });
    expect(await optionRow(p.optionId)).toEqual({ stock: 3, reserved: 1 });

    // A different checkout (another phone) replaces it; the waiting attempt is closed.
    const other = await place(p.buyer.id, p.seller.id, { phone: '+255754000111' });
    expect(other.order_id).not.toBe(again.order_id);
    expect(await orderRow(again.order_id)).toMatchObject({ status: 'CANCELLED', cancel_reason: 'REPLACED' });
    expect(await optionRow(p.optionId)).toEqual({ stock: 3, reserved: 1 });
  });

  it('the buyer cancels an unpaid order; the deadline cancels it too, and the stock comes back', async () => {
    const p = await placed({ qty: 2 });
    const stranger = await createUser();
    await expectJa(one('SELECT * FROM fn_cancel_unpaid_order($1, $2)', [stranger.id, p.orderId]), 'JA404', 'ORDER_NOT_FOUND');
    expect(await one('SELECT * FROM fn_cancel_unpaid_order($1, $2)', [p.buyer.id, p.orderId])).toMatchObject({ status: 'CANCELLED' });
    expect(await optionRow(p.optionId)).toEqual({ stock: 3, reserved: 0 });
    expect((await one('SELECT status FROM payment_bills WHERE order_id = $1', [p.orderId], owner)).status).toBe('CANCELLED');

    const late = await placed();
    expect(await one('SELECT * FROM fn_expire_unpaid_order($1)', [late.orderId])).toMatchObject({ cancelled: false });
    await backdate(`UPDATE orders SET payment_due_at = now() - interval '1 minute' WHERE id = $1`, [late.orderId]);
    expect((await q(`SELECT * FROM fn_list_payment_work('ORDERS', 500)`)).map((r) => r.id)).toContain(late.orderId);
    expect(await one('SELECT * FROM fn_expire_unpaid_order($1)', [late.orderId])).toMatchObject({ cancelled: true });
    expect(await orderRow(late.orderId)).toMatchObject({ status: 'CANCELLED', cancelled_by: 'SYSTEM', cancel_reason: 'PAYMENT_TIMEOUT' });
    await expectJa(startPay(late.buyer.id, late.orderId), 'JA409', 'ORDER_NOT_AWAITING_PAYMENT');
  });
});

describe('payments (design §5.3, §6.3, §6.4; SP-04, SP-05, SP-07)', () => {
  it('a push paid by callback: order PAID, stock taken, cart emptied, both told; the same callback twice is a no-op', async () => {
    const p = await placed({ qty: 2 });
    await expectJa(startPay(p.buyer.id, p.orderId, 'MPESA', null).then(() => startPay(p.buyer.id, p.orderId)), 'JA409', 'PAYMENT_IN_PROGRESS');
    const [attempt] = await q('SELECT * FROM payment_attempts WHERE order_id = $1', [p.orderId], owner);
    expect(attempt).toMatchObject({ status: 'CREATED', msisdn: MSISDN, channel: 'MPESA' });
    expect(await sent(attempt.id)).toMatchObject({ status: 'SENT' });

    const ref = `cb-${randomBytes(4).toString('hex')}`;
    const r = await result({ ref, billRef: p.bill.reference, amount: 42000, merchant: p.seller.lipa });
    expect(r).toMatchObject({ result: 'processed', processing: 'APPLIED', order_status: 'PAID', attempt_status: 'SUCCEEDED' });
    expect(r.notification_ids).toHaveLength(2);
    expect(await optionRow(p.optionId)).toEqual({ stock: 1, reserved: 0 });
    expect(await cart(p.buyer.id)).toEqual([]);
    expect(await one('SELECT status FROM deliveries WHERE order_id = $1', [p.orderId], owner)).toEqual({ status: 'UNASSIGNED' });
    expect((await q('SELECT type FROM notifications WHERE order_id = $1 ORDER BY type', [p.orderId], owner)).map((n) => n.type))
      .toEqual(['ORDER_PAID', 'PAYMENT_RECEIVED']);

    const dup = await result({ ref, billRef: p.bill.reference, amount: 42000, merchant: p.seller.lipa });
    expect(dup).toMatchObject({ result: 'duplicate', order_status: 'PAID' });
    expect(await optionRow(p.optionId)).toEqual({ stock: 1, reserved: 0 });
    await expectJa(startPay(p.buyer.id, p.orderId), 'JA409', 'ALREADY_PAID');

    const events = await q('SELECT * FROM fn_get_order_events($1, $2, 0, 100)', [p.buyer.id, p.orderId]);
    expect(events.map((e) => e.status)).toEqual(['AWAITING_PAYMENT', 'BILL_ISSUED', 'CREATED', 'SENT', 'SUCCEEDED', 'PAID']);
    const after = await q('SELECT * FROM fn_get_order_events($1, $2, $3, 100)', [p.buyer.id, p.orderId, events[3].seq]);
    expect(after.map((e) => e.status)).toEqual(['SUCCEEDED', 'PAID']);
  });

  it('holds a success for the wrong amount or merchant, or one missing them; an admin resolves it', async () => {
    for (const bad of [{ amount: 1000 }, { merchant: '99999999' }, { amount: null }, { merchant: null }]) {
      const p = await placed();
      const a = await startPay(p.buyer.id, p.orderId);
      await sent(a.attempt_id);
      const r = await result({ billRef: p.bill.reference, amount: Number(p.bill.amount_tzs), merchant: p.seller.lipa, ...bad });
      expect(r).toMatchObject({ processing: 'HELD', order_status: 'AWAITING_PAYMENT', attempt_status: 'HELD' });
    }
    const p = await placed();
    const a = await startPay(p.buyer.id, p.orderId);
    await sent(a.attempt_id);
    await result({ billRef: p.bill.reference, amount: 1, merchant: p.seller.lipa });
    const admin = await createAdmin();
    expect((await q(`SELECT * FROM fn_admin_list_payments($1, 'HELD')`, [admin])).map((x) => x.attempt_id)).toContain(a.attempt_id);
    await expectJa(one('SELECT * FROM fn_admin_resolve_payment($1, $2, true, $3, $4, $5)', [admin, a.attempt_id, '', codeHash('1'), SEAL]), 'JA422', 'NOTE_REQUIRED');
    const done = await one('SELECT * FROM fn_admin_resolve_payment($1, $2, true, $3, $4, $5)',
      [admin, a.attempt_id, 'Gateway statement shows the full amount', codeHash('1'), SEAL]);
    expect(done).toMatchObject({ status: 'SUCCEEDED', order_status: 'PAID' });
    expect(await one('SELECT action FROM moderation_actions WHERE target_order_id = $1', [p.orderId], owner)).toEqual({ action: 'RESOLVE_PAYMENT' });
  });

  it('a HELD payment stops a second charge, a cancel, the deadline and a G5 that would go round the admin', async () => {
    const p = await placed();
    const a = await startPay(p.buyer.id, p.orderId);
    await sent(a.attempt_id);
    await result({ billRef: p.bill.reference, amount: 1, merchant: p.seller.lipa });
    await expectJa(startPay(p.buyer.id, p.orderId, 'AIRTEL'), 'JA409', 'PAYMENT_BEING_CHECKED');
    await expectJa(startPay(p.buyer.id, p.orderId, 'QR'), 'JA409', 'PAYMENT_BEING_CHECKED');
    await expectJa(one('SELECT * FROM fn_cancel_unpaid_order($1, $2)', [p.buyer.id, p.orderId]), 'JA409', 'PAYMENT_BEING_CHECKED');
    await expectJa(place(p.buyer.id, p.seller.id), 'JA409', 'PAYMENT_BEING_CHECKED');

    const g5 = await result({ source: 'STATUS_QUERY', ref: `G5-${randomBytes(4).toString('hex')}`, billRef: p.bill.reference, amount: null, merchant: null });
    expect(g5).toMatchObject({ processing: 'NO_CHANGE', order_status: 'AWAITING_PAYMENT' });

    await backdate(`UPDATE orders SET payment_due_at = now() - interval '1 minute' WHERE id = $1`, [p.orderId]);
    expect((await q(`SELECT * FROM fn_list_payment_work('ORDERS', 500)`)).map((r) => r.id)).not.toContain(p.orderId);
    expect(await one('SELECT * FROM fn_expire_unpaid_order($1)', [p.orderId])).toMatchObject({ cancelled: false });
    const admin = await createAdmin();
    await one('SELECT * FROM fn_admin_resolve_payment($1, $2, false, $3, $4, $5)', [admin, a.attempt_id, 'Nothing on the statement', codeHash('1'), SEAL]);
    expect(await one('SELECT * FROM fn_expire_unpaid_order($1)', [p.orderId])).toMatchObject({ cancelled: true });
  });

  it('a prompt on the phone stops the cancel; an attempt the API never finished expires; an abandoned card page is still asked about', async () => {
    const p = await placed();
    const push = await startPay(p.buyer.id, p.orderId);
    await expectJa(one('SELECT * FROM fn_cancel_unpaid_order($1, $2)', [p.buyer.id, p.orderId]), 'JA409', 'PAYMENT_IN_PROGRESS');
    await backdate(`UPDATE payment_attempts SET created_at = now() - interval '3 minutes' WHERE id = $1`, [push.attempt_id]);
    expect((await q(`SELECT * FROM fn_list_payment_work('ATTEMPTS', 500)`)).map((r) => r.id)).toContain(push.attempt_id);
    expect(await one('SELECT * FROM fn_expire_payment_attempt($1)', [push.attempt_id])).toMatchObject({ changed: true, status: 'EXPIRED' });

    const card = await startPay(p.buyer.id, p.orderId, 'CARD');
    await sent(card.attempt_id, 1800);
    await backdate(`UPDATE payment_attempts SET created_at = now() - interval '2 minutes' WHERE id = $1`, [card.attempt_id]);
    await startPay(p.buyer.id, p.orderId, 'QR');
    const again = await startPay(p.buyer.id, p.orderId, 'MIXX');
    expect((await one('SELECT status FROM payment_attempts WHERE id = $1', [card.attempt_id], owner)).status).toBe('SUPERSEDED');
    const work = (await q(`SELECT * FROM fn_list_payment_work('ATTEMPTS', 500)`)).find((r) => r.id === card.attempt_id);
    expect(work).toMatchObject({ channel: 'CARD', due_at: null });
    await backdate(`UPDATE orders SET payment_due_at = now() - interval '1 minute' WHERE id = $1`, [p.orderId]);
    expect((await q(`SELECT * FROM fn_list_payment_work('ORDERS', 500)`)).find((r) => r.id === p.orderId)).toMatchObject({ channel: 'CARD' });
    expect(await result({ source: 'STATUS_QUERY', ref: `G5-${randomBytes(4).toString('hex')}`, billRef: p.bill.reference, attempt: card.attempt_id,
      amount: null, merchant: null })).toMatchObject({ processing: 'APPLIED', order_status: 'PAID' });
    expect((await one('SELECT status FROM payment_attempts WHERE id = $1', [again.attempt_id], owner)).status).toBe('SUPERSEDED');
  });

  it('payment history: the buyer sees every attempt, the seller the money received, nobody else anything', async () => {
    const p = await placed();
    const failed = await startPay(p.buyer.id, p.orderId, 'AIRTEL');
    await one(`SELECT * FROM fn_record_attempt_failed($1, 'Invalid MSISDN format', NULL)`, [failed.attempt_id]);
    const paid = await startPay(p.buyer.id, p.orderId, 'MIXX');
    await sent(paid.attempt_id);
    expect(await q(`SELECT * FROM fn_get_payments($1, 'SELLER')`, [p.seller.id])).toEqual([]);
    const ref = `cb-${randomBytes(4).toString('hex')}`;
    await result({ ref, billRef: p.bill.reference, amount: Number(p.bill.amount_tzs), merchant: p.seller.lipa });

    const mine = await q(`SELECT * FROM fn_get_payments($1, 'BUYER')`, [p.buyer.id]);
    expect(mine.map((r) => [r.channel, r.status])).toEqual([['MIXX', 'SUCCEEDED'], ['AIRTEL', 'FAILED']]);
    expect(mine[0]).toMatchObject({ order_id: p.orderId, receipt: ref, bill_reference: p.bill.reference, msisdn: MSISDN, order_status: 'PAID', buyer: null });
    expect(mine[1]).toMatchObject({ gateway_message: 'Invalid MSISDN format', receipt: null });
    expect(await q(`SELECT * FROM fn_get_payments($1, 'BUYER', ARRAY['FAILED']::payment_attempt_status[], $2)`, [p.buyer.id, p.orderId])).toHaveLength(1);

    const received = await q(`SELECT * FROM fn_get_payments($1, 'SELLER')`, [p.seller.id]);
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ attempt_id: paid.attempt_id, msisdn: null, gateway_message: null, receipt: ref });
    expect(received[0].buyer).toMatchObject({ id: p.buyer.id });
    expect(await q(`SELECT * FROM fn_get_payments($1, 'BUYER')`, [p.seller.id])).toEqual([]);
    await expectJa(q(`SELECT * FROM fn_get_payments($1, 'SELLER')`, [p.buyer.id]), 'JA403', 'NOT_A_SELLER');
    await expectJa(q(`SELECT * FROM fn_get_payments($1, 'ADMIN')`, [p.buyer.id]), 'JA400', 'VALIDATION_FAILED');
  });

  it('a failure fails the attempt and keeps the order open; an unknown bill is recorded unmatched', async () => {
    const p = await placed();
    const a = await startPay(p.buyer.id, p.orderId);
    await sent(a.attempt_id);
    expect(await result({ billRef: p.bill.reference, outcome: 'PENDING' })).toMatchObject({ attempt_status: 'PENDING_CONFIRMATION' });
    expect(await result({ billRef: p.bill.reference, outcome: 'FAILED' })).toMatchObject({ attempt_status: 'FAILED', order_status: 'AWAITING_PAYMENT' });
    const next = await startPay(p.buyer.id, p.orderId);
    expect(next.status).toBe('CREATED');

    const none = await result({ billRef: 'KDL-999999999' });
    expect(none).toMatchObject({ result: 'payment_not_found', processing: 'UNMATCHED' });
    const admin = await createAdmin();
    expect((await q(`SELECT * FROM fn_admin_list_payment_results($1, 'UNMATCHED')`, [admin])).map((r) => r.bill_reference)).toContain('KDL-999999999');
  });

  it('a late success revives a timed-out order while the stock is free; otherwise a refund is owed', async () => {
    const p = await placed({ stock: 1 });
    const a = await startPay(p.buyer.id, p.orderId);
    await sent(a.attempt_id);
    await backdate(`UPDATE orders SET payment_due_at = now() - interval '1 minute' WHERE id = $1`, [p.orderId]);
    await one('SELECT * FROM fn_expire_unpaid_order($1)', [p.orderId]);
    expect(await optionRow(p.optionId)).toEqual({ stock: 1, reserved: 0 });
    const r = await result({ billRef: p.bill.reference, amount: Number(p.bill.amount_tzs), merchant: p.seller.lipa });
    expect(r).toMatchObject({ order_status: 'PAID', attempt_status: 'SUCCEEDED' });
    expect(await optionRow(p.optionId)).toEqual({ stock: 0, reserved: 0 });
    expect((await q('SELECT status FROM order_events WHERE order_id = $1 ORDER BY id', [p.orderId], owner)).map((e) => e.status)).toContain('PAID_LATE');

    const gone = await placed({ stock: 1 });
    await one('SELECT * FROM fn_cancel_unpaid_order($1, $2)', [gone.buyer.id, gone.orderId]);
    const other = await createUser();
    await setCart(other.id, gone.optionId, 1);
    await place(other.id, gone.seller.id);
    const late = await result({ billRef: gone.bill.reference, amount: Number(gone.bill.amount_tzs), merchant: gone.seller.lipa });
    expect(late).toMatchObject({ order_status: 'CANCELLED', attempt_status: 'SUCCEEDED' });
    expect(flagsOf(late.flags)).toEqual(['REFUND_OWED']);
    expect(late.notification_ids).toHaveLength(2);
  });

  it('a second payment for a paid bill is DOUBLE_PAID; a racing pair of callbacks pays once', async () => {
    const p = await paid();
    const second = await result({ billRef: p.bill.reference, amount: Number(p.bill.amount_tzs), merchant: p.seller.lipa });
    expect(second).toMatchObject({ order_status: 'PAID' });
    expect(flagsOf(second.flags)).toEqual(['REFUND_OWED', 'DOUBLE_PAID']);
    expect(await optionRow(p.optionId)).toEqual({ stock: 2, reserved: 0 });

    const race = await placed({ stock: 5, qty: 2 });
    const a = await startPay(race.buyer.id, race.orderId);
    await sent(a.attempt_id);
    const db = inject('db');
    const pool = new pg.Pool({ connectionString: db.appUrl, max: 2 });
    const [c1, c2] = await Promise.all([pool.connect(), pool.connect()]);
    try {
      const args = { billRef: race.bill.reference, amount: Number(race.bill.amount_tzs), merchant: race.seller.lipa };
      const [x, y] = await Promise.all([result({ ...args, ref: 'race-a' }, c1), result({ ...args, ref: 'race-b' }, c2)]);
      expect([x.flags, y.flags].map((f) => flagsOf(f).length).sort((m, n) => m - n)).toEqual([0, 2]);
    } finally {
      c1.release();
      c2.release();
      await pool.end();
    }
    expect(await optionRow(race.optionId)).toEqual({ stock: 3, reserved: 0 });
  });

  it('one live attempt, a push limit per order, QR without a gateway call, card via a status answer', async () => {
    const p = await placed();
    await expectJa(one('SELECT * FROM fn_start_payment_attempt($1, $2, $3, $4, NULL, NULL)', [p.buyer.id, p.orderId, 'MPESA', '0754']), 'JA400', 'MSISDN_INVALID');
    const qr = await startPay(p.buyer.id, p.orderId, 'QR');
    expect(qr).toMatchObject({ status: 'SENT', qr_payload: '000201010212QR' });
    expect((await startPay(p.buyer.id, p.orderId, 'QR')).attempt_id).toBe(qr.attempt_id);

    for (let i = 0; i < 5; i++) {
      const a = await startPay(p.buyer.id, p.orderId);
      await backdate(`UPDATE payment_attempts SET created_at = now() - interval '2 minutes' WHERE id = $1`, [a.attempt_id]);
    }
    await expectJa(startPay(p.buyer.id, p.orderId), 'JA429', 'TOO_MANY_PAYMENT_REQUESTS');
    expect((await one('SELECT status FROM payment_attempts WHERE id = $1', [qr.attempt_id], owner)).status).toBe('SUPERSEDED');

    const card = await startPay(p.buyer.id, p.orderId, 'CARD', 'pay-1');
    expect(await startPay(p.buyer.id, p.orderId, 'CARD', 'pay-1')).toMatchObject({ attempt_id: card.attempt_id, replayed: true });
    await sent(card.attempt_id, 1800);
    expect((await q(`SELECT * FROM fn_list_payment_work('ATTEMPTS', 500)`)).map((r) => r.id)).toContain(card.attempt_id);
    const g5 = await result({ source: 'STATUS_QUERY', ref: `G5-${randomBytes(4).toString('hex')}`, billRef: p.bill.reference,
      attempt: card.attempt_id, amount: null, merchant: null });
    expect(g5).toMatchObject({ processing: 'APPLIED', attempt_status: 'SUCCEEDED', order_status: 'PAID' });
    const mine = await one('SELECT * FROM fn_get_payment_attempt($1, $2)', [p.buyer.id, card.attempt_id]);
    expect(mine).toMatchObject({ status: 'SUCCEEDED', order_status: 'PAID', channel: 'CARD' });
    await expectJa(one('SELECT * FROM fn_get_payment_attempt($1, $2)', [p.seller.id, card.attempt_id]), 'JA404', 'PAYMENT_NOT_FOUND');
  });

  it('an attempt nobody answered expires; a bill that keeps failing can be asked for again', async () => {
    const p = await placed();
    const a = await startPay(p.buyer.id, p.orderId);
    await sent(a.attempt_id);
    expect(await one('SELECT * FROM fn_expire_payment_attempt($1)', [a.attempt_id])).toMatchObject({ changed: false });
    await backdate(`UPDATE payment_attempts SET expires_at = now() - interval '1 second' WHERE id = $1`, [a.attempt_id]);
    expect(await one('SELECT * FROM fn_expire_payment_attempt($1)', [a.attempt_id])).toMatchObject({ changed: true, status: 'EXPIRED' });

    const seller = await makeSeller();
    const { optionId } = await product(seller);
    const buyer = await createUser();
    await setCart(buyer.id, optionId, 1);
    const order = await place(buyer.id, seller.id);
    expect((await q(`SELECT * FROM fn_list_payment_work('BILLS', 500)`)).map((r) => r.id)).toContain(order.bill_id);
    expect(await one(`SELECT * FROM fn_record_bill_failed($1, 'timeout', false, NULL)`, [order.bill_id])).toMatchObject({ bill_status: 'PENDING', tries: 1 });
    expect(await one(`SELECT * FROM fn_record_bill_failed($1, 'timeout', true, NULL)`, [order.bill_id])).toMatchObject({ bill_status: 'FAILED', tries: 2 });
    await expectJa(startPay(buyer.id, order.order_id), 'JA409', 'PAYMENT_NOT_READY');
    expect(await one('SELECT * FROM fn_retry_bill($1, $2)', [buyer.id, order.order_id])).toMatchObject({ bill_status: 'PENDING' });
    expect(await one('SELECT * FROM fn_get_bill_to_issue($1)', [order.bill_id])).toMatchObject({ status: 'PENDING', merchant_code: seller.lipa });
  });
});

describe('delivery (BR-SH-17…19, design §9)', () => {
  async function agentFor(seller: Shop): Promise<TestUser> {
    const agent = await createUser();
    const invited = await one('SELECT * FROM fn_invite_shop_agent($1, $2)', [seller.id, agent.username]);
    expect(invited.notification_id).toBeTruthy();
    expect(await one('SELECT * FROM fn_answer_agent_invite($1, $2, true)', [agent.id, seller.id])).toMatchObject({ status: 'ACTIVE' });
    return agent;
  }
  const handover = (viewer: string, order: string, code: string) =>
    one('SELECT * FROM fn_delivery_handover($1, $2, $3)', [viewer, order, codeHash(code)]);

  it('agents: invite, accept, refusals, remove', async () => {
    const seller = await makeSeller();
    const agent = await agentFor(seller);
    await expectJa(one('SELECT * FROM fn_invite_shop_agent($1, $2)', [seller.id, agent.username]), 'JA409', 'ALREADY_AGENT');
    await expectJa(one('SELECT * FROM fn_invite_shop_agent($1, $2)', [seller.id, seller.username]), 'JA400', 'AGENT_IS_YOU');
    await expectJa(one('SELECT * FROM fn_invite_shop_agent($1, $2)', [seller.id, 'nobody_here_x']), 'JA404', 'USER_NOT_FOUND');
    const other = await createUser();
    await expectJa(one('SELECT * FROM fn_invite_shop_agent($1, $2)', [other.id, agent.username]), 'JA403', 'NOT_A_SELLER');
    expect((await q('SELECT * FROM fn_get_shop_agents($1)', [seller.id])).map((a) => a.status)).toEqual(['ACTIVE']);
    expect((await q('SELECT * FROM fn_get_my_agent_shops($1)', [agent.id]))[0]).toMatchObject({ seller_id: seller.id, status: 'ACTIVE' });
    await expectJa(one('SELECT * FROM fn_answer_agent_invite($1, $2, true)', [other.id, seller.id]), 'JA404', 'INVITE_NOT_FOUND');
  });

  it('assigned, collected, on the way with location, delivered by the code, then completed', async () => {
    const p = await paid();
    const agent = await agentFor(p.seller);
    const stranger = await createUser();
    await expectJa(one('SELECT * FROM fn_assign_delivery($1, $2, $3)', [p.seller.id, p.orderId, stranger.id]), 'JA404', 'AGENT_NOT_FOUND');
    const assigned = await one('SELECT * FROM fn_assign_delivery($1, $2, $3)', [p.seller.id, p.orderId, agent.id]);
    expect(assigned).toMatchObject({ delivery_status: 'ASSIGNED', agent_id: agent.id });
    expect(assigned.notification_id).toBeTruthy();

    await expectJa(one('SELECT * FROM fn_delivery_collected($1, $2)', [stranger.id, p.orderId]), 'JA404', 'ORDER_NOT_FOUND');
    await expectJa(one('SELECT * FROM fn_get_order($1, $2)', [stranger.id, p.orderId]), 'JA404', 'ORDER_NOT_FOUND');
    const seen = await one('SELECT * FROM fn_get_order($1, $2)', [agent.id, p.orderId]);
    expect(seen).toMatchObject({ my_role: 'AGENT', phone: PHONE, bill: null, handover_available: false });
    await expectJa(handover(agent.id, p.orderId, '4821'), 'JA409', 'INVALID_STATE');

    expect(await one('SELECT * FROM fn_delivery_collected($1, $2)', [agent.id, p.orderId])).toMatchObject({ order_status: 'SENT' });
    await expectJa(one('SELECT * FROM fn_add_delivery_locations($1, $2, $3)', [agent.id, p.orderId, '[]']), 'JA400', 'LOCATIONS_INVALID');
    await expectJa(one('SELECT * FROM fn_add_delivery_locations($1, $2, $3)', [agent.id, p.orderId, JSON.stringify([{ at: new Date().toISOString(), lat: -6.8, lng: 39.2, accuracyM: 10 }])]), 'JA409', 'INVALID_STATE');
    await one('SELECT * FROM fn_delivery_start($1, $2)', [agent.id, p.orderId]);
    const now = Date.now();
    const kept = await one('SELECT * FROM fn_add_delivery_locations($1, $2, $3)', [agent.id, p.orderId, JSON.stringify([
      { at: new Date(now - 10_000).toISOString(), lat: -6.80, lng: 39.20, accuracyM: 12 },
      { at: new Date(now).toISOString(), lat: -6.79, lng: 39.21, accuracyM: 8 },
      { at: new Date(now - 600_000).toISOString(), lat: -6.70, lng: 39.10, accuracyM: 8 },
      { at: new Date(now).toISOString(), lat: -6.79, lng: 39.21, accuracyM: 900 },
      { lat: 'x' }])]);
    expect(kept).toMatchObject({ kept: 2, lat: -6.79, lng: 39.21, accuracy_m: 8, buyer_id: p.buyer.id });
    expect(await one('SELECT * FROM fn_get_delivery_location($1, $2)', [p.buyer.id, p.orderId])).toMatchObject({ delivery_status: 'ON_THE_WAY', lat: -6.79, destination_lat: -6.77 });
    await expectJa(one('SELECT * FROM fn_get_delivery_location($1, $2)', [agent.id, p.orderId]), 'JA404', 'ORDER_NOT_FOUND');

    const code = await one('SELECT * FROM fn_get_handover_code($1, $2)', [p.buyer.id, p.orderId]);
    expect(Buffer.from(code.sealed)).toEqual(SEAL);
    await expectJa(one('SELECT * FROM fn_get_handover_code($1, $2)', [agent.id, p.orderId]), 'JA404', 'HANDOVER_CODE_NOT_AVAILABLE');
    expect(await handover(agent.id, p.orderId, '0000')).toMatchObject({ result: 'WRONG_CODE', tries_left: 4 });
    const done = await handover(agent.id, p.orderId, '4821');
    expect(done).toMatchObject({ result: 'DELIVERED', order_status: 'DELIVERED' });
    expect(done.notification_ids).toHaveLength(2);
    expect((await orderRow(p.orderId)).handover_sealed).toBeNull();
    expect((await one('SELECT * FROM fn_get_delivery_location($1, $2)', [p.buyer.id, p.orderId])).lat).toBeNull();

    expect((await q('SELECT * FROM fn_get_my_deliveries($1, false)', [agent.id]))[0]).toMatchObject({ order_id: p.orderId, delivery_status: 'DELIVERED' });
    expect(await one('SELECT * FROM fn_confirm_received($1, $2)', [p.buyer.id, p.orderId])).toMatchObject({ order_status: 'COMPLETED' });
  });

  it('five wrong codes lock the handover until the seller unlocks it; pick-up uses the code at the shop', async () => {
    const p = await paid();
    await one('SELECT * FROM fn_seller_mark_sent($1, $2)', [p.seller.id, p.orderId]);
    for (let i = 0; i < 4; i++) await handover(p.seller.id, p.orderId, '1111');
    expect(await handover(p.seller.id, p.orderId, '1111')).toMatchObject({ result: 'LOCKED' });
    expect(await handover(p.seller.id, p.orderId, '4821')).toMatchObject({ result: 'LOCKED' });
    expect(flagsOf((await orderRow(p.orderId)).flags)).toEqual(['HANDOVER_LOCKED']);
    await one('SELECT * FROM fn_seller_unlock_handover($1, $2)', [p.seller.id, p.orderId]);
    expect(await handover(p.seller.id, p.orderId, '4821')).toMatchObject({ result: 'DELIVERED' });

    const pick = await paid({ fulfilment: 'PICKUP', pickup: true });
    expect(await one('SELECT count(*)::int AS n FROM deliveries WHERE order_id = $1', [pick.orderId], owner)).toEqual({ n: 0 });
    expect(await one('SELECT * FROM fn_seller_mark_ready($1, $2)', [pick.seller.id, pick.orderId])).toMatchObject({ order_status: 'READY_FOR_PICKUP' });
    await expectJa(handover(pick.buyer.id, pick.orderId, '4821'), 'JA404', 'ORDER_NOT_FOUND');
    expect(await handover(pick.seller.id, pick.orderId, '4821')).toMatchObject({ result: 'DELIVERED' });
  });

  it('a failed delivery can be tried again; removing an agent hands their deliveries back', async () => {
    const p = await paid();
    const agent = await agentFor(p.seller);
    await one('SELECT * FROM fn_assign_delivery($1, $2, $3)', [p.seller.id, p.orderId, agent.id]);
    await one('SELECT * FROM fn_delivery_collected($1, $2)', [agent.id, p.orderId]);
    await expectJa(one('SELECT * FROM fn_delivery_failed($1, $2, $3)', [agent.id, p.orderId, 'x']), 'JA400', 'REASON_REQUIRED');
    const failed = await one('SELECT * FROM fn_delivery_failed($1, $2, $3)', [agent.id, p.orderId, 'Nobody at the address']);
    expect(failed.notification_id).toBeTruthy();
    expect(await one('SELECT * FROM fn_assign_delivery($1, $2, NULL)', [p.seller.id, p.orderId])).toMatchObject({ agent_id: p.seller.id });
    expect((await orderRow(p.orderId)).status).toBe('PAID');

    const q2 = await paid();
    const a2 = await agentFor(q2.seller);
    await one('SELECT * FROM fn_assign_delivery($1, $2, $3)', [q2.seller.id, q2.orderId, a2.id]);
    const back = await q('SELECT * FROM fn_remove_shop_agent($1, $2)', [q2.seller.id, a2.id]);
    expect(back).toMatchObject([{ order_id: q2.orderId, delivery_status: 'UNASSIGNED' }]);
    await expectJa(one('SELECT * FROM fn_get_order($1, $2)', [a2.id, q2.orderId]), 'JA404', 'ORDER_NOT_FOUND');
  });
});

describe('after payment: cancel, problems, refunds, completion (BR-SH-11…14, design §10)', () => {
  it('a seller cancel owes a refund; an admin records it', async () => {
    const p = await paid();
    await expectJa(one('SELECT * FROM fn_seller_cancel_paid_order($1, $2, $3)', [p.buyer.id, p.orderId, 'Out of stock']), 'JA404', 'ORDER_NOT_FOUND');
    const c = await one('SELECT * FROM fn_seller_cancel_paid_order($1, $2, $3)', [p.seller.id, p.orderId, 'Out of stock']);
    expect(c).toMatchObject({ order_status: 'CANCELLED' });
    expect(flagsOf(c.flags)).toEqual(['REFUND_OWED']);
    const admin = await createAdmin();
    expect((await q(`SELECT * FROM fn_admin_list_orders($1, NULL, 'REFUND_OWED')`, [admin])).map((o) => o.order_id)).toContain(p.orderId);
    const refunded = await one('SELECT * FROM fn_admin_record_refund($1, $2, $3)', [admin, p.orderId, 'Seller sent it back by Lipa']);
    expect(refunded).toMatchObject({ order_status: 'REFUNDED' });
    expect(flagsOf(refunded.flags)).toEqual([]);
    await expectJa(one('SELECT * FROM fn_admin_record_refund($1, $2, $3)', [admin, p.orderId, 'Again']), 'JA409', 'INVALID_STATE');
    const page = await one('SELECT * FROM fn_admin_get_order($1, $2)', [admin, p.orderId]);
    expect(page.history.map((h: Row) => h.action)).toEqual(['RECORD_REFUND']);
    expect(page.attempts[0]).toMatchObject({ status: 'SUCCEEDED', channel: 'MPESA' });
    expect(page.results).toHaveLength(1);
  });

  it('a problem is decided by an admin; its location trail is audited', async () => {
    const p = await paid();
    await expectJa(one('SELECT * FROM fn_raise_order_problem($1, $2, $3)', [p.buyer.id, p.orderId, 'x']), 'JA400', 'PROBLEM_INVALID');
    expect(await one('SELECT * FROM fn_raise_order_problem($1, $2, $3)', [p.buyer.id, p.orderId, 'Never arrived']))
      .toMatchObject({ order_status: 'PROBLEM_RAISED' });
    await expectJa(one('SELECT * FROM fn_raise_order_problem($1, $2, $3)', [p.buyer.id, p.orderId, 'Again']), 'JA409', 'PROBLEM_ALREADY_RAISED');
    const admin = await createAdmin();
    expect(await q('SELECT * FROM fn_admin_get_order_locations($1, $2)', [admin, p.orderId])).toEqual([]);
    expect((await one(`SELECT count(*)::int AS n FROM admin_audit_log WHERE action = 'ORDER_LOCATIONS_VIEWED' AND target_id = $1`, [p.orderId], owner)).n).toBe(1);
    expect(await one('SELECT * FROM fn_admin_decide_order_problem($1, $2, false, $3)', [admin, p.orderId, 'Agent photo shows handover']))
      .toMatchObject({ order_status: 'COMPLETED' });

    const other = await paid();
    await expectJa(one('SELECT * FROM fn_admin_get_order_locations($1, $2)', [admin, other.orderId]), 'JA409', 'LOCATIONS_NOT_AVAILABLE');
  });

  it('delivered orders complete after 3 days; old location points are purged', async () => {
    const p = await paid();
    await one('SELECT * FROM fn_seller_mark_sent($1, $2)', [p.seller.id, p.orderId]);
    await one('SELECT * FROM fn_delivery_handover($1, $2, $3)', [p.seller.id, p.orderId, codeHash('4821')]);
    await backdate(`UPDATE orders SET delivered_at = now() - interval '4 days' WHERE id = $1`, [p.orderId]);
    const done = await q('SELECT * FROM fn_maint_auto_complete_orders(3, 500)');
    expect(done.map((d) => d.order_id)).toContain(p.orderId);
    expect((await orderRow(p.orderId)).status).toBe('COMPLETED');

    await owner.query(`INSERT INTO delivery_locations (order_id, at, lat, lng, accuracy_m) VALUES ($1, now(), -6.8, 39.2, 5)`, [p.orderId]);
    await backdate(`UPDATE deliveries SET delivered_at = now() - interval '8 days' WHERE order_id = $1`, [p.orderId]);
    expect((await one('SELECT * FROM fn_maint_purge_delivery_locations(7)')).deleted).toBeGreaterThanOrEqual(1);
    expect((await one('SELECT count(*)::int AS n FROM delivery_locations WHERE order_id = $1', [p.orderId], owner)).n).toBe(0);
  });

  it('lists orders for buyer and seller, and nobody else sees them', async () => {
    const p = await paid();
    expect((await q(`SELECT * FROM fn_get_orders($1, 'BUYER')`, [p.buyer.id]))[0]).toMatchObject({ order_id: p.orderId, status: 'PAID', item_count: 1 });
    const mine = await q(`SELECT * FROM fn_get_orders($1, 'SELLER', ARRAY['PAID']::order_status[])`, [p.seller.id]);
    expect(mine[0]).toMatchObject({ order_id: p.orderId, delivery_status: 'UNASSIGNED' });
    expect(mine[0].buyer.username).toBe(p.buyer.username);
    await expectJa(q(`SELECT * FROM fn_get_orders($1, 'SELLER')`, [p.buyer.id]), 'JA403', 'NOT_A_SELLER');
    const order = await one('SELECT * FROM fn_get_order($1, $2)', [p.buyer.id, p.orderId]);
    expect(order).toMatchObject({ my_role: 'BUYER', handover_available: true, total_tzs: '22000' });
    expect(order.bill).toMatchObject({ status: 'PAID', reference: p.bill.reference });
    const stranger = await createUser();
    await expectJa(q('SELECT * FROM fn_get_order_events($1, $2, 0, 10)', [stranger.id, p.orderId]), 'JA404', 'ORDER_NOT_FOUND');
  });
});

describe('seller transactions and sales summary (K6 P8)', () => {
  /** Today in Tanzania, as the summary counts days. */
  const today = async () => (await one(`SELECT (now() AT TIME ZONE 'Africa/Dar_es_Salaam')::date::text AS d`)).d as string;

  it('lists an order to its seller from the moment it is placed, then says how it was paid', async () => {
    const p = await placed();
    const waiting = await q(`SELECT * FROM fn_get_orders($1, 'SELLER', ARRAY['AWAITING_PAYMENT']::order_status[])`, [p.seller.id]);
    expect(waiting[0]).toMatchObject({ order_id: p.orderId, status: 'AWAITING_PAYMENT', paid_at: null, paid_channel: null });
    expect(waiting[0].buyer).toMatchObject({ username: p.buyer.username });

    const attempt = await startPay(p.buyer.id, p.orderId, 'MIXX');
    await sent(attempt.attempt_id);
    await result({ billRef: p.bill.reference, amount: Number(p.bill.amount_tzs), merchant: p.seller.lipa });
    const [row] = await q(`SELECT * FROM fn_get_orders($1, 'SELLER')`, [p.seller.id]);
    expect(row).toMatchObject({ order_id: p.orderId, status: 'PAID', paid_channel: 'MIXX' });
    expect(row.paid_at).not.toBeNull();
  });

  it('filters by the day an order was placed', async () => {
    const p = await placed();
    await backdate(`UPDATE orders SET created_at = now() - interval '3 days' WHERE id = $1`, [p.orderId]);
    const all = (from: string | null, to: string | null) =>
      q(`SELECT * FROM fn_get_orders($1, 'SELLER', NULL, NULL, NULL, 20, $2, $3)`, [p.seller.id, from, to]);
    expect(await all(null, null)).toHaveLength(1);
    expect(await all(new Date(Date.now() - 86_400_000).toISOString(), null)).toHaveLength(0);
    expect(await all(new Date(Date.now() - 4 * 86_400_000).toISOString(), new Date(Date.now() - 2 * 86_400_000).toISOString())).toHaveLength(1);
  });

  it('adds up each day: placed, paid, money received, cancelled, delivered', async () => {
    const p = await paid({ price: 20000, fee: 2000 });
    const other = await placed({ price: 5000, fee: 0 });
    // A second, unpaid order to the same shop, cancelled by its buyer.
    const { optionId } = await product(p.seller, { price: 1000 });
    const buyer2 = await createUser();
    await setCart(buyer2.id, optionId, 1);
    const unpaid = await place(buyer2.id, p.seller.id);
    await one('SELECT * FROM fn_cancel_unpaid_order($1, $2)', [buyer2.id, unpaid.order_id]);

    const d = await today();
    const days = await q('SELECT *, day::text AS d FROM fn_get_shop_summary($1, $2::date - 2, $2::date)', [p.seller.id, d]);
    expect(days.map((x) => x.d)).toEqual([d, expect.any(String), expect.any(String)]);
    expect(days[0]).toMatchObject({ orders_placed: 2, orders_paid: 1, payments: 1, received_tzs: '22000', orders_cancelled: 1, orders_delivered: 0 });
    expect(days[1]).toMatchObject({ orders_placed: 0, orders_paid: 0, payments: 0, received_tzs: '0' });

    // Yesterday's payment lands on yesterday; another shop's orders never count.
    await backdate(`UPDATE payment_attempts SET settled_at = now() - interval '1 day' WHERE order_id = $1 AND status = 'SUCCEEDED'`, [p.orderId]);
    const again = await q('SELECT * FROM fn_get_shop_summary($1, $2::date - 2, $2::date)', [p.seller.id, d]);
    expect(again[0]).toMatchObject({ payments: 0, received_tzs: '0' });
    expect(again[1]).toMatchObject({ payments: 1, received_tzs: '22000' });
    expect((await q('SELECT * FROM fn_get_shop_summary($1, $2::date, $2::date)', [other.seller.id, d]))[0])
      .toMatchObject({ orders_placed: 1, payments: 0 });
  });

  it('refuses a buyer, a missing date, a backwards range and more than 93 days', async () => {
    const p = await placed();
    const d = await today();
    await expectJa(q('SELECT * FROM fn_get_shop_summary($1, $2::date, $2::date)', [p.buyer.id, d]), 'JA403', 'NOT_A_SELLER');
    await expectJa(q('SELECT * FROM fn_get_shop_summary($1, NULL, $2::date)', [p.seller.id, d]), 'JA400', 'VALIDATION_FAILED');
    await expectJa(q('SELECT * FROM fn_get_shop_summary($1, $2::date, $2::date - 1)', [p.seller.id, d]), 'JA400', 'VALIDATION_FAILED');
    await expectJa(q('SELECT * FROM fn_get_shop_summary($1, $2::date - 93, $2::date)', [p.seller.id, d]), 'JA400', 'VALIDATION_FAILED');
    expect(await q('SELECT * FROM fn_get_shop_summary($1, $2::date - 92, $2::date)', [p.seller.id, d])).toHaveLength(93);
  });
});
