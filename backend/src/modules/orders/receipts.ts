// Receipts (K6 P8, App Flow §16.14): a paid order's receipt as a PDF, for its buyer and its seller.
//
// The app shows the receipt itself; Download opens a link in the phone's browser, which saves the PDF.
// A browser carries no token, so the link is signed instead: POST /orders/:id/receipt-link checks the
// viewer may see the receipt and returns /receipts/<token>, which works for 10 minutes. The token holds
// the order, the viewer and the language, HMAC-signed with a key only the API has; the PDF is then
// read as that viewer, so a link never shows more than its viewer could see in the app (the payer's
// number only to the buyer).
import { Injectable } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { ApiError } from '../../common/errors/api-error.js';
import { AppConfig } from '../../config/app-config.js';
import { PaymentsProcedures } from '../../infrastructure/db-procedures/payments.procedures.js';
import { CHANNEL_NAMES } from '../payments/payments.dto.js';
import type { Order } from './orders.dto.js';
import { OrdersService } from './orders.service.js';
import { PAGE, PdfDocument } from './receipt-pdf.js';

export const RECEIPT_LINK_MINUTES = 10;
const KEY_LABEL = ':receipt-link';
const ZONE = 'Africa/Dar_es_Salaam';

export type ReceiptLang = 'en' | 'sw';

interface LinkClaims { o: string; u: string; l: ReceiptLang; e: number }

export interface ReceiptPayment { channel: string; amountTzs: number; receipt: string | null; settledAt: string | null; msisdn: string | null }
export interface ReceiptData { order: Order; payments: ReceiptPayment[]; billReference: string | null }

@Injectable()
export class Receipts {
  private readonly key: string;

  constructor(
    config: AppConfig,
    private readonly orders: OrdersService,
    private readonly payments: PaymentsProcedures,
  ) {
    this.key = config.authCodeSecret + KEY_LABEL;
  }

  /** The order and its payments as `viewerId` may see them; refuses an unpaid order or a delivery agent. */
  async data(viewerId: string, orderId: string): Promise<ReceiptData> {
    const order = await this.orders.get(viewerId, orderId);
    if (order.myRole === 'AGENT') throw new ApiError(404, 'ORDER_NOT_FOUND');
    if (!order.paidAt) throw new ApiError(409, 'RECEIPT_NOT_AVAILABLE', 'The order has not been paid.');
    const rows = await this.payments.list(viewerId, order.myRole === 'SELLER' ? 'SELLER' : 'BUYER', ['SUCCEEDED'], orderId, undefined, 10);
    return {
      order,
      billReference: order.bill?.reference ?? rows[0]?.bill_reference ?? null,
      payments: rows.reverse().map((r) => ({
        channel: r.channel!, amountTzs: r.amount_tzs!, receipt: r.receipt, settledAt: r.settled_at?.toISOString() ?? null, msisdn: r.msisdn,
      })),
    };
  }

  /** A link to the PDF that works for 10 minutes. */
  async link(viewerId: string, orderId: string, lang: ReceiptLang, now = Date.now()): Promise<{ path: string; expiresAt: string }> {
    await this.data(viewerId, orderId);
    const e = Math.floor(now / 1000) + RECEIPT_LINK_MINUTES * 60;
    const body = Buffer.from(JSON.stringify({ o: orderId, u: viewerId, l: lang, e } satisfies LinkClaims)).toString('base64url');
    return { path: `/api/v1/receipts/${body}.${this.sign(body)}`, expiresAt: new Date(e * 1000).toISOString() };
  }

  /** The PDF behind a link, or null when the link is wrong or expired. */
  async pdf(token: string, now = Date.now()): Promise<{ file: Buffer; filename: string } | null> {
    const claims = this.verify(token, now);
    if (!claims) return null;
    let data: ReceiptData;
    try {
      data = await this.data(claims.u, claims.o);
    } catch (e) {
      if (e instanceof ApiError && e.status < 500) return null;
      throw e;
    }
    return { file: renderReceipt(data, claims.l), filename: `Kidili-receipt-${data.order.number}.pdf` };
  }

  private sign(body: string): string {
    return createHmac('sha256', this.key).update(body, 'utf8').digest('base64url');
  }

  private verify(token: string, now: number): LinkClaims | null {
    const [body, sig, extra] = token.split('.');
    if (!body || !sig || extra !== undefined) return null;
    const expected = Buffer.from(this.sign(body));
    const given = Buffer.from(sig);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    try {
      const c = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Partial<LinkClaims>;
      if (typeof c.o !== 'string' || typeof c.u !== 'string' || typeof c.e !== 'number' || (c.l !== 'en' && c.l !== 'sw')) return null;
      return c.e * 1000 > now ? (c as LinkClaims) : null;
    } catch {
      return null;
    }
  }
}

// ── The page ──

const WORDS = {
  en: {
    receipt: 'Receipt', receiptNo: 'Receipt no.', order: 'Order', paidOn: 'Paid', shop: 'Shop', buyer: 'Buyer', how: 'How it comes',
    DELIVERY: 'Delivery', PICKUP: 'Pick-up at the shop', status: 'Status', item: 'Item', qty: 'Qty', price: 'Price', amount: 'Amount',
    items: 'Items', delivery: 'Delivery', total: 'Total', payments: 'Payment', method: 'Method', reference: 'Reference', number: 'Number',
    when: 'When', paidTotal: 'Paid', note: 'Paid straight into the shop’s Lipa account. Keep this receipt, and quote its number if you need help with this order.',
    made: 'Made', erased: 'Account deleted',
    statuses: {
      AWAITING_PAYMENT: 'Waiting for payment', PAID: 'Paid', READY_FOR_PICKUP: 'Ready for pick-up', SENT: 'On the way', DELIVERED: 'Delivered',
      COMPLETED: 'Completed', CANCELLED: 'Cancelled', PROBLEM_RAISED: 'Problem reported', REFUNDED: 'Refunded',
    } as Record<string, string>,
  },
  sw: {
    receipt: 'Risiti', receiptNo: 'Namba ya risiti', order: 'Oda', paidOn: 'Ililipwa', shop: 'Duka', buyer: 'Mnunuzi', how: 'Jinsi ya kupokea',
    DELIVERY: 'Kuletewa', PICKUP: 'Kuchukua dukani', status: 'Hali', item: 'Bidhaa', qty: 'Idadi', price: 'Bei', amount: 'Kiasi',
    items: 'Bidhaa', delivery: 'Gharama ya kuletewa', total: 'Jumla', payments: 'Malipo', method: 'Njia ya malipo', reference: 'Kumbukumbu',
    number: 'Namba ya simu', when: 'Lini', paidTotal: 'Kilicholipwa',
    note: 'Imelipwa moja kwa moja kwenye akaunti ya Lipa ya duka. Hifadhi risiti hii, na taja namba yake ukihitaji msaada kuhusu oda hii.',
    made: 'Imetolewa', erased: 'Akaunti imefutwa',
    statuses: {
      AWAITING_PAYMENT: 'Inasubiri malipo', PAID: 'Imelipwa', READY_FOR_PICKUP: 'Iko tayari kuchukuliwa', SENT: 'Iko njiani', DELIVERED: 'Imefikishwa',
      COMPLETED: 'Imekamilika', CANCELLED: 'Imesitishwa', PROBLEM_RAISED: 'Tatizo limeripotiwa', REFUNDED: 'Pesa zimerudishwa',
    } as Record<string, string>,
  },
};

// The app's light palette (mobile/src/theme/tokens.ts): brand purple, text, muted text, border, cream.
const PURPLE = [0x5b, 0x2e, 0xbf] as const;
const INK = [0x1e, 0x1a, 0x16] as const;
const MUTED = [0x6b, 0x62, 0x59] as const;
const RULE = [0xec, 0xe6, 0xdc] as const;
const CREAM = [0xf3, 0xee, 0xe6] as const;
const WHITE = [255, 255, 255] as const;

export const formatTzs = (n: number) => `TSh ${Math.round(n).toLocaleString('en-US')}`;

export function formatWhen(iso: string, lang: ReceiptLang): string {
  return new Intl.DateTimeFormat(lang === 'sw' ? 'sw-TZ' : 'en-GB', {
    timeZone: ZONE, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(iso));
}

/** "0754 •••456": enough for the payer to recognise their number. */
export const maskMsisdn = (m: string) => {
  const local = m.replace(/^\+?255/, '0');
  return `${local.slice(0, 4)} •••${local.slice(-3)}`;
};

/** The receipt as a PDF (one page for most orders; more for a long list of items). */
export function renderReceipt({ order, payments, billReference }: ReceiptData, lang: ReceiptLang, now = new Date()): Buffer {
  const w = WORDS[lang];
  const doc = new PdfDocument();
  const left = 48;
  const right = PAGE.width - 48;
  let y = PAGE.height;

  // The purple band, then the facts.
  doc.rect(0, PAGE.height - 96, PAGE.width, 96, PURPLE);
  doc.text('Kidili', left, PAGE.height - 56, { size: 26, font: 'bold', color: WHITE });
  doc.text(w.receipt, right, PAGE.height - 50, { size: 16, font: 'bold', color: WHITE, align: 'right' });
  doc.text(`${w.order} #${order.number}`, right, PAGE.height - 70, { size: 11, color: WHITE, align: 'right' });
  y = PAGE.height - 130;

  const buyer = order.buyer ? (order.buyer.displayName ? `${order.buyer.displayName} (@${order.buyer.username})` : `@${order.buyer.username}`) : w.erased;
  const facts: [string, string][] = [
    [w.receiptNo, billReference ?? `#${order.number}`],
    [w.paidOn, order.paidAt ? formatWhen(order.paidAt, lang) : ''],
    [w.shop, order.shop?.shopName ?? ''],
    [w.buyer, buyer],
    [w.how, w[order.fulfilment as 'DELIVERY' | 'PICKUP'] ?? order.fulfilment],
    [w.status, w.statuses[order.status] ?? order.status],
  ];
  for (const [label, value] of facts) {
    doc.text(label, left, y, { size: 10, color: MUTED });
    for (const [i, line] of PdfDocument.wrap(value, 10.5, right - left - 140, 'bold').entries()) {
      doc.text(line, left + 140, y - i * 14, { size: 10.5, font: 'bold', color: INK });
      if (i > 0) y -= 14;
    }
    y -= 20;
  }

  // The items.
  y -= 8;
  const cols = { qty: right - 190, price: right - 95, amount: right };
  const header = () => {
    doc.rect(left - 8, y - 6, right - left + 16, 22, CREAM);
    doc.text(w.item, left, y + 1, { size: 9.5, font: 'bold', color: MUTED });
    doc.text(w.qty, cols.qty, y + 1, { size: 9.5, font: 'bold', color: MUTED, align: 'right' });
    doc.text(w.price, cols.price, y + 1, { size: 9.5, font: 'bold', color: MUTED, align: 'right' });
    doc.text(w.amount, cols.amount, y + 1, { size: 9.5, font: 'bold', color: MUTED, align: 'right' });
    y -= 26;
  };
  const room = (needed: number) => {
    if (y - needed > 70) return;
    doc.addPage();
    y = PAGE.height - 60;
    doc.text(`Kidili · ${w.receipt} · ${w.order} #${order.number}`, left, y, { size: 9, color: MUTED });
    y -= 28;
  };
  header();
  for (const item of order.items) {
    const name = item.optionLabel ? `${item.name} (${item.optionLabel})` : item.name;
    const lines = PdfDocument.wrap(name, 10.5, cols.qty - left - 40);
    room(lines.length * 14 + 10);
    lines.forEach((line, i) => doc.text(line, left, y - i * 14, { size: 10.5, color: INK }));
    doc.text(String(item.quantity), cols.qty, y, { size: 10.5, color: INK, align: 'right' });
    doc.text(formatTzs(item.priceTzs), cols.price, y, { size: 10.5, color: INK, align: 'right' });
    doc.text(formatTzs(item.priceTzs * item.quantity), cols.amount, y, { size: 10.5, color: INK, align: 'right' });
    y -= lines.length * 14 + 8;
    doc.line(left, y + 4, right, y + 4, RULE);
    y -= 12;
  }

  // Totals.
  room(80);
  const total = (label: string, value: string, strong = false) => {
    doc.text(label, cols.price, y, { size: strong ? 12 : 10.5, font: strong ? 'bold' : 'regular', color: strong ? INK : MUTED, align: 'right' });
    doc.text(value, cols.amount, y, { size: strong ? 12 : 10.5, font: strong ? 'bold' : 'regular', color: INK, align: 'right' });
    y -= strong ? 22 : 17;
  };
  y -= 4;
  total(w.items, formatTzs(order.itemsTzs));
  if (order.fulfilment === 'DELIVERY') total(w.delivery, formatTzs(order.deliveryTzs));
  total(w.total, formatTzs(order.totalTzs), true);

  // How it was paid.
  if (payments.length) {
    room(40 + payments.length * 60);
    y -= 10;
    doc.text(w.payments, left, y, { size: 12, font: 'bold', color: PURPLE });
    y -= 20;
    for (const p of payments) {
      const lines: [string, string | null][] = [
        [w.method, CHANNEL_NAMES[p.channel] ?? p.channel],
        [w.paidTotal, formatTzs(p.amountTzs)],
        [w.reference, p.receipt],
        [w.number, p.msisdn ? maskMsisdn(p.msisdn) : null],
        [w.when, p.settledAt ? formatWhen(p.settledAt, lang) : null],
      ];
      for (const [label, value] of lines) {
        if (!value) continue;
        doc.text(label, left, y, { size: 10, color: MUTED });
        doc.text(value, left + 140, y, { size: 10.5, color: INK });
        y -= 16;
      }
      y -= 8;
    }
  }

  // The note at the foot of the last page.
  room(60);
  doc.line(left, 92, right, 92, RULE);
  PdfDocument.wrap(w.note, 9, right - left).forEach((line, i) => doc.text(line, left, 76 - i * 12, { size: 9, color: MUTED }));
  doc.text(`${w.made} ${formatWhen(now.toISOString(), lang)}`, left, 40, { size: 8, color: MUTED });
  doc.text('kidili', right, 40, { size: 8, font: 'bold', color: PURPLE, align: 'right' });

  return doc.toBuffer({ title: `Kidili ${w.receipt} #${order.number}` });
}
