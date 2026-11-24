// Shops → Orders and Payments in the portal (design §14; security doc SP-19; K6 P4): the orders list
// and its filters, an order's page (bill, attempts with the masked gateway log, callbacks, timeline),
// each money action with its note (settle a held payment, record a refund, close a problem, unlock
// the handover), the audited location trail, the payment queues, and the dashboard tile with the
// sidebar's count.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { useSession } from '@/stores/session';
import { renderAt } from '@/test/render';

const admin = { id: 'a1', email: 'moda@jamiiair.test', displayName: 'Moda', role: 'MODERATOR' as const };
const AT = '2026-11-23T08:00:00Z';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const listItem = (extra: object = {}) => ({
  orderId: 'or1', number: 1001, status: 'PAID', fulfilment: 'DELIVERY', flags: [], totalTzs: 48000, itemCount: 1,
  buyerId: 'u1', buyerUsername: 'amina', sellerId: 'u9', sellerUsername: 'neema', shopName: 'Neema Fashions',
  billStatus: 'PAID', deliveryStatus: 'UNASSIGNED', createdAt: AT, ...extra,
});

const heldAttempt = {
  id: 'pa1', channel: 'MPESA', msisdn: '+255754123456', status: 'HELD', providerRef: 'MP123', callbackReference: 'cb-1',
  amountTzs: 40000, gatewayMessage: null, heldReason: 'AMOUNT_MISMATCH', requestLog: { request: { msisdn: '2557****456' }, answer: { Status: 0 } },
  createdAt: AT, sentAt: AT, expiresAt: AT, settledAt: null,
};

const detail = (extra: object = {}) => ({
  orderId: 'or1', number: 1001, status: 'AWAITING_PAYMENT', fulfilment: 'DELIVERY', flags: [], itemsTzs: 45000, deliveryTzs: 3000,
  totalTzs: 48000, address: { text: 'Mtaa wa Uhuru 12', region: 'Dar es Salaam', landmark: null, lat: null, lng: null },
  phone: '+255754123456', note: null, paymentDueAt: AT, paidAt: null, deliveredAt: null, completedAt: null, cancelledAt: null,
  cancelledBy: null, cancelReason: null, problemAt: null, problemDetails: null, refundedAt: null, handoverTries: 0, createdAt: AT,
  items: [{ productId: 'pr1', optionId: 'o1', name: 'Kitenge dress', optionLabel: 'S', cover: null, priceTzs: 45000, quantity: 1 }],
  buyer: { id: 'u1', username: 'amina', displayName: 'Amina', avatarUrl: null, status: 'ACTIVE' },
  seller: { id: 'u9', username: 'neema', displayName: 'Neema', avatarUrl: null, shopName: 'Neema Fashions', lipaCode: '30400227',
    suspendedAt: null, suspendedReason: null },
  events: [
    { seq: 1, kind: 'ORDER', status: 'AWAITING_PAYMENT', actor: 'BUYER', actorId: 'u1', note: null, data: null, at: AT },
    { seq: 2, kind: 'PAYMENT', status: 'HELD', actor: 'SYSTEM', actorId: null, note: null, data: null, at: AT },
  ],
  bill: { id: 'b1', reference: 'KDL-1001', gatewayRef: 'G-9', amountTzs: 48000, merchantCode: '30400227', status: 'ISSUED', tries: 1,
    lastError: null, expiresAt: AT, issuedAt: AT, paidAt: null, requestLog: {} },
  attempts: [heldAttempt],
  results: [{ id: 'r1', source: 'CALLBACK', reference: 'cb-1', attemptId: 'pa1', outcome: 'SUCCESS', amountTzs: 40000, merchantCode: '30400227',
    transactionRef: 'T1', resultCode: '0', resultMessage: 'Success', processing: 'HELD', reason: 'AMOUNT_MISMATCH', sourceIp: '10.0.0.5',
    payload: {}, receivedAt: AT }],
  delivery: { status: 'UNASSIGNED', agent: null, agentIsSeller: false, assignedAt: null, collectedAt: null, startedAt: null,
    deliveredAt: null, failedAt: null, failReason: null },
  history: [], locationPoints: 0, ...extra,
});

let calls: { method: string; path: string; search: string; body: unknown }[] = [];
let order = detail();
const posted = (path: string) => calls.filter((c) => c.method === 'POST' && c.path === path);

function api() {
  calls = [];
  global.fetch = vi.fn(async (input: Request | string) => {
    const request = typeof input === 'string' ? new Request(input) : input;
    const { pathname, search } = new URL(request.url, 'http://portal.test');
    const body: unknown = request.method === 'POST' ? await request.clone().json().catch(() => null) : null;
    calls.push({ method: request.method, path: pathname, search, body });
    if (pathname === '/api/v1/admin/auth/refresh') return json(200, { accessToken: 'token-1', expiresIn: 900, admin: useSession.getState().admin });
    if (pathname === '/api/v1/admin/orders') {
      const owed = search.includes('flag=REFUND_OWED');
      return json(200, { items: owed ? [listItem({ status: 'CANCELLED', flags: ['REFUND_OWED'] })] : [listItem()], nextCursor: null });
    }
    if (pathname === '/api/v1/admin/orders/or1') return json(200, order);
    if (pathname === '/api/v1/admin/orders/or1/locations') return json(200, { items: [{ at: AT, lat: -6.8161, lng: 39.2803, accuracyM: 12 }] });
    if (pathname.startsWith('/api/v1/admin/orders/or1/')) return json(200, { orderId: 'or1', status: 'COMPLETED', flags: [] });
    if (pathname === '/api/v1/admin/payments/pa1/resolve') return json(200, { attemptId: 'pa1', status: 'SUCCEEDED', orderId: 'or1', orderStatus: 'PAID', flags: [] });
    if (pathname === '/api/v1/admin/payments') {
      return json(200, { items: search.includes('status=HELD') ? [{ attemptId: 'pa1', orderId: 'or1', orderNumber: 1001, orderStatus: 'AWAITING_PAYMENT',
        flags: [], channel: 'MPESA', status: 'HELD', amountTzs: 40000, billAmountTzs: 48000, heldReason: 'AMOUNT_MISMATCH', gatewayMessage: null,
        buyerUsername: 'amina', shopName: 'Neema Fashions', createdAt: AT, settledAt: null }] : [], nextCursor: null });
    }
    if (pathname === '/api/v1/admin/payment-results') {
      return json(200, { items: [{ resultId: 'r9', source: 'CALLBACK', reference: 'cb-9', billReference: 'KDL-9999', orderId: null, orderNumber: null,
        attemptId: null, outcome: 'SUCCESS', amountTzs: 5000, merchantCode: '111', resultCode: '0', resultMessage: null, processing: 'UNMATCHED',
        reason: 'payment_not_found', sourceIp: '10.0.0.5', receivedAt: AT }], nextCursor: null });
    }
    if (pathname === '/api/v1/admin/dashboard') {
      return json(200, { openReports: 0, oldestOpenReportAt: null, suspendedUsers: 0, invitesRemaining: 5, registeredUsers: 10, metrics: {} });
    }
    return json(200, {});
  }) as unknown as typeof fetch;
}

beforeEach(() => {
  useSession.setState({ status: 'signedIn', accessToken: 'token-1', admin, startedAt: Date.now(), notice: null });
  order = detail();
  api();
});

afterEach(() => {
  vi.restoreAllMocks();
});

const note = async (user: ReturnType<typeof userEvent.setup>, text: string) => {
  const dialog = await screen.findByRole('dialog');
  await user.type(within(dialog).getByLabelText('Reason'), text);
  return dialog;
};

describe('Orders (design §14)', () => {
  it('lists orders, filters by flag, and both pages are in the sidebar with what waits', async () => {
    const user = userEvent.setup();
    renderAt(<App />, '/orders');
    expect((await screen.findByRole('link', { name: '#1001' })).getAttribute('href')).toBe('/orders/or1');
    expect(screen.getByText('TSh 48,000')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Orders' })).toBeTruthy();
    // One payment is held: the sidebar says so from any page.
    expect(await screen.findByRole('link', { name: /^Payments.*1/ })).toBeTruthy();

    await user.selectOptions(screen.getByLabelText('Flag'), 'REFUND_OWED');
    await waitFor(() => expect(calls.some((c) => c.path === '/api/v1/admin/orders' && c.search.includes('flag=REFUND_OWED'))).toBe(true));
    expect(await within(screen.getByRole('table')).findByText('Refund owed')).toBeTruthy();
  });

  it('an order with a held payment: the bill, the masked log, the callback; Settle sends the note', async () => {
    const user = userEvent.setup();
    renderAt(<App />, '/orders/or1');
    expect(await screen.findByRole('heading', { name: 'Order #1001' })).toBeTruthy();
    expect(screen.getByText('KDL-1001')).toBeTruthy();
    expect(screen.getByText('Lipa code 30400227')).toBeTruthy();
    expect(screen.getAllByText('The amount paid is not the bill’s amount').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Gateway request and answer (masked)').length).toBe(1);
    expect(screen.getByText('cb-1')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Settle: it reached the seller' }));
    const dialog = await note(user, 'Gateway statement shows TSh 48,000 to 30400227');
    await user.click(within(dialog).getByRole('button', { name: 'Settle it' }));
    await waitFor(() => expect(posted('/api/v1/admin/payments/pa1/resolve')).toHaveLength(1));
    expect(posted('/api/v1/admin/payments/pa1/resolve')[0]!.body).toEqual({ succeeded: true, note: 'Gateway statement shows TSh 48,000 to 30400227' });
  });

  it('a seller-cancelled order with a refund owed: Record the seller’s refund', async () => {
    const user = userEvent.setup();
    order = detail({ status: 'CANCELLED', cancelledBy: 'SELLER', cancelReason: 'Sold out', flags: ['REFUND_OWED'], attempts: [], results: [] });
    renderAt(<App />, '/orders/or1');
    expect(await screen.findByText('“Sold out”')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Record the seller’s refund' }));
    const dialog = await note(user, 'Lipa ref RF-1');
    await user.click(within(dialog).getByRole('button', { name: 'Record it' }));
    await waitFor(() => expect(posted('/api/v1/admin/orders/or1/refund-recorded')[0]?.body).toEqual({ note: 'Lipa ref RF-1' }));
  });

  it('a problem: close it without a refund, and see the location trail (audited)', async () => {
    const user = userEvent.setup();
    order = detail({ status: 'PROBLEM_RAISED', problemAt: AT, problemDetails: 'Wrong size', attempts: [], results: [], locationPoints: 3,
      delivery: { ...detail().delivery, status: 'DELIVERED', deliveredAt: AT } });
    renderAt(<App />, '/orders/or1');
    expect(await screen.findByText('“Wrong size”')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Show the location trail' }));
    expect(posted('/api/v1/admin/orders/or1/locations')).toHaveLength(0); // not before the admin confirms
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Show it' }));
    expect(await screen.findByRole('link', { name: '-6.81610, 39.28030' })).toBeTruthy();
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('button', { name: 'Close without a refund' }));
    const dialog = await note(user, 'Photos show the right size');
    await user.click(within(dialog).getByRole('button', { name: 'Close it' }));
    await waitFor(() => expect(posted('/api/v1/admin/orders/or1/problem/decide')[0]?.body).toEqual({ refunded: false, note: 'Photos show the right size' }));
  });

  it('a locked handover can be unlocked with a note', async () => {
    const user = userEvent.setup();
    order = detail({ status: 'SENT', flags: ['HANDOVER_LOCKED'], handoverTries: 5, attempts: [], results: [] });
    renderAt(<App />, '/orders/or1');
    await user.click(await screen.findByRole('button', { name: 'Unlock the handover' }));
    const dialog = await note(user, 'Buyer confirmed by phone');
    await user.click(within(dialog).getByRole('button', { name: 'Unlock' }));
    await waitFor(() => expect(posted('/api/v1/admin/orders/or1/handover/unlock')[0]?.body).toEqual({ note: 'Buyer confirmed by phone' }));
  });
});

describe('Payments (design §14)', () => {
  it('opens on the held queue; the unmatched callbacks are a tab away', async () => {
    const user = userEvent.setup();
    renderAt(<App />, '/payments');
    expect((await screen.findByRole('link', { name: '#1001' })).getAttribute('href')).toBe('/orders/or1');
    expect(screen.getByText('bill TSh 48,000')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Unmatched callbacks' }));
    expect(await screen.findByText('KDL-9999')).toBeTruthy();
    expect(calls.some((c) => c.path === '/api/v1/admin/payment-results' && c.search.includes('processing=UNMATCHED'))).toBe(true);
  });

  it('the dashboard says how many payments wait for review', async () => {
    renderAt(<App />, '/');
    expect(await screen.findByText('Payments waiting for review')).toBeTruthy();
    expect(await screen.findByText(/unmatched callback/)).toBeTruthy();
  });
});
