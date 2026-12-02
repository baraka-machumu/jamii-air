import { inflateSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../common/errors/api-error.js';
import type { AppConfig } from '../../config/app-config.js';
import type { PaymentsProcedures } from '../../infrastructure/db-procedures/payments.procedures.js';
import type { Order } from './orders.dto.js';
import type { OrdersService } from './orders.service.js';
import { PdfDocument } from './receipt-pdf.js';
import { maskMsisdn, type ReceiptData, Receipts, renderReceipt } from './receipts.js';

const ORDER_ID = '0193a0b1-0000-7000-8000-000000000001';
const BUYER_ID = '0193a0b1-0000-7000-8000-0000000000b1';

function order(over: Partial<Order> = {}): Order {
  return {
    id: ORDER_ID, number: 1006, myRole: 'BUYER', status: 'PAID', fulfilment: 'DELIVERY', flags: [], itemsTzs: 40000, deliveryTzs: 2000,
    totalTzs: 42000, address: null, phone: '+255754123456', note: null, paymentDueAt: null, paidAt: '2026-12-02T07:37:00.000Z',
    readyAt: null, sentAt: null, deliveredAt: null, completedAt: null, cancelledAt: null, cancelledBy: null, cancelReason: null,
    problemAt: null, problemDetails: null, refundedAt: null, createdAt: '2026-12-02T07:36:00.000Z',
    items: [{ productId: null, optionId: null, name: 'Kitenge dress (Ankara)', optionLabel: 'Size M', cover: null, priceTzs: 20000, quantity: 2 }],
    shop: { sellerId: 's1', shopName: 'Duka la Neema' }, buyer: { id: BUYER_ID, username: 'amina', displayName: 'Amina Juma', avatarUrl: null },
    delivery: null, bill: { status: 'PAID', reference: 'KDL-1006', qrPayload: null, amountTzs: 42000 }, handoverAvailable: true, lastSeq: 4,
    ...over,
  };
}

const data = (over: Partial<Order> = {}): ReceiptData => ({
  order: order(over), billReference: 'KDL-1006',
  payments: [{ channel: 'MIXX', amountTzs: 42000, receipt: 'AZM123456', settledAt: '2026-12-02T07:37:00.000Z', msisdn: '255754123456' }],
});

/** Every text shown on the PDF's pages, in order. */
function texts(pdf: Buffer): string[] {
  const raw = pdf.toString('latin1');
  const out: string[] = [];
  for (const m of raw.matchAll(/stream\n([\s\S]*?)\nendstream/g)) {
    const ops = inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1');
    for (const t of ops.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)) {
      out.push(t[1].replace(/\\([()\\])/g, '$1').replace(/\\(\d{3})/g, (_, o: string) => String.fromCharCode(parseInt(o, 8))));
    }
  }
  return out;
}

describe('PdfDocument', () => {
  it('writes a PDF whose cross-reference table points at each object', () => {
    const doc = new PdfDocument();
    doc.text('Hello (world)', 50, 700);
    const pdf = doc.toBuffer({ title: 'Test' });
    const raw = pdf.toString('latin1');
    expect(raw.startsWith('%PDF-1.4')).toBe(true);
    expect(raw.trimEnd().endsWith('%%EOF')).toBe(true);
    const start = Number(/startxref\n(\d+)/.exec(raw)![1]);
    expect(raw.slice(start, start + 4)).toBe('xref');
    const offsets = [...raw.slice(start).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    offsets.forEach((o, i) => expect(raw.slice(o, o + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
    expect(texts(pdf)).toEqual(['Hello (world)']);
  });

  it('measures and wraps text, and prints what WinAnsi lacks as ?', () => {
    expect(PdfDocument.width('0', 10)).toBeCloseTo(5.56);
    expect(PdfDocument.width('W', 10, 'bold')).toBeCloseTo(9.44);
    const lines = PdfDocument.wrap('one two three four five six seven', 10, 60);
    expect(lines.length).toBeGreaterThan(1);
    lines.forEach((l) => expect(PdfDocument.width(l, 10)).toBeLessThanOrEqual(60));
    const doc = new PdfDocument();
    doc.text('Shop’s — café 🛍️ 店', 0, 0);
    expect(texts(doc.toBuffer({ title: 't' }))[0]).toBe('Shop\x92s \x97 caf\xe9 ?? ?');
  });
});

describe('renderReceipt', () => {
  it('shows the order, the items, the totals and the payment', () => {
    const t = texts(renderReceipt(data(), 'en', new Date('2026-12-02T08:00:00Z')));
    for (const s of ['Kidili', 'Receipt', 'Order #1006', 'KDL-1006', 'Duka la Neema', 'Amina Juma (@amina)', 'Delivery',
      'Kitenge dress (Ankara) (Size M)', '2', 'TSh 20,000', 'TSh 40,000', 'TSh 2,000', 'TSh 42,000', 'Mixx by Yas', 'AZM123456', '0754 \x95\x95\x95456']) {
      expect(t).toContain(s);
    }
    expect(t.join(' ')).toContain('10:37'); // Tanzania time
  });

  it('speaks Swahili, leaves out delivery for a pick-up and the number for a seller', () => {
    const d = data({ fulfilment: 'PICKUP', myRole: 'SELLER', bill: null, deliveryTzs: 0, totalTzs: 40000 });
    d.payments[0].msisdn = null;
    const t = texts(renderReceipt(d, 'sw'));
    expect(t).toContain('Risiti');
    expect(t).toContain('Kuchukua dukani');
    expect(t).not.toContain('Gharama ya kuletewa');
    expect(t.some((s) => s.includes('0754'))).toBe(false);
  });

  it('runs onto a second page for a long order', () => {
    const items = Array.from({ length: 60 }, (_, i) => ({
      productId: null, optionId: null, name: `Item ${i + 1}`, optionLabel: '', cover: null, priceTzs: 1000, quantity: 1,
    }));
    const pdf = renderReceipt(data({ items }), 'en');
    expect(pdf.toString('latin1')).toMatch(/\/Count [2-9]/);
    expect(texts(pdf)).toContain('Item 60');
  });

  it('masks the payer’s number', () => {
    expect(maskMsisdn('255754123456')).toBe('0754 •••456');
  });
});

describe('Receipts links', () => {
  const config = { authCodeSecret: 'x'.repeat(40) } as AppConfig;
  const make = (o: Order = order()) => {
    const get = vi.fn().mockResolvedValue(o);
    const list = vi.fn().mockResolvedValue([{ channel: 'MIXX', amount_tzs: 42000, receipt: 'AZM1', settled_at: new Date(), msisdn: null, bill_reference: 'KDL-1006' }]);
    const receipts = new Receipts(config, { get } as unknown as OrdersService, { list } as unknown as PaymentsProcedures);
    return { receipts, get, list };
  };

  it('signs a link that opens the PDF as the same viewer for 10 minutes', async () => {
    const { receipts, get, list } = make();
    const now = Date.parse('2026-12-02T08:00:00Z');
    const link = await receipts.link(BUYER_ID, ORDER_ID, 'sw', now);
    expect(link.expiresAt).toBe('2026-12-02T08:10:00.000Z');
    const token = link.path.replace('/api/v1/receipts/', '');
    const found = await receipts.pdf(token, now + 9 * 60_000);
    expect(found?.filename).toBe('Kidili-receipt-1006.pdf');
    expect(texts(found!.file)).toContain('Risiti');
    expect(get).toHaveBeenLastCalledWith(BUYER_ID, ORDER_ID);
    expect(list).toHaveBeenLastCalledWith(BUYER_ID, 'BUYER', ['SUCCEEDED'], ORDER_ID, undefined, 10);

    expect(await receipts.pdf(token, now + 11 * 60_000)).toBeNull();
    const [body, sig] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url').toString()), u: 'someone-else' })).toString('base64url');
    expect(await receipts.pdf(`${forged}.${sig}`, now)).toBeNull();
    expect(await receipts.pdf('junk', now)).toBeNull();
  });

  it('refuses an unpaid order and a delivery agent', async () => {
    await expect(make(order({ paidAt: null, status: 'AWAITING_PAYMENT' })).receipts.link(BUYER_ID, ORDER_ID, 'en'))
      .rejects.toMatchObject({ status: 409, code: 'RECEIPT_NOT_AVAILABLE' });
    await expect(make(order({ myRole: 'AGENT' })).receipts.link(BUYER_ID, ORDER_ID, 'en')).rejects.toBeInstanceOf(ApiError);
  });
});
