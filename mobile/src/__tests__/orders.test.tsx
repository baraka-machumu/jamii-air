// Kidili K6 P3 against a stubbed API and a fake live connection: buying, paying and delivering in
// Shops (App Flow §16.8, §16.9; design §4–§10). Add to cart and Buy now; the cart grouped by shop
// with its flags; checkout (the exact request and its Idempotency-Key); the bill shown before
// anything is paid, then Pay; paying by push followed
// live — paid, failed and tried again, timed out, a reconnect that catches up, the 5 s check —
// by card (the card page, back to Kidili) and by QR; a bill not ready yet; the buyer's order with
// the handover code and I received it; the seller's orders, assigning a delivery and pick-up; the
// agent's invitations and a delivery closed with the buyer's code; adding a delivery agent.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { Alert, Linking, Share } from 'react-native';
import { notificationPath } from '@/api/notifications';
import { tokenStore } from '@/auth/tokenStore';
import { closeSheet } from '@/components/Sheet';
import { qrPath } from '@/components/orders/QrCode';
import { hideToast } from '@/components/Toast';
import { linkTarget } from '@/links/pendingLink';
import { resetOrderLive } from '@/orders/live';
import { resetPayIntents, setPayIntent } from '@/orders/pay';
import { useCheckoutMemory } from '@/stores/checkout';
import { useHomeSection } from '@/stores/home';
import { useSession } from '@/stores/session';
import { useSettings } from '@/stores/settings';
import { emptyPage, json, me, type StubRequest, stubApi } from '@/test/api';
import { routes } from '@/test/routes';
import { pressSheet } from '@/test/sheet';

// Each test renders the whole router; in the full parallel run that can pass 15 s.
jest.setTimeout(40_000);

jest.mock('@expo-google-fonts/nunito', () => ({ useFonts: () => [true], Nunito_800ExtraBold: 1 }));
jest.mock('@/auth/tokenStore', () => jest.requireActual('@/test/memoryTokenStore'));

// The live connection: lets a test play the server's events (and a reconnect).
const mockHandlers: Record<string, (payload?: unknown) => void> = {};
jest.mock('socket.io-client', () => ({
  io: jest.fn(() => ({
    on: (event: string, handler: (payload?: unknown) => void) => { mockHandlers[event] = handler; },
    emit: jest.fn(),
    disconnect: jest.fn(),
  })),
}));
const serverSends = (event: string, payload?: unknown) => act(() => { mockHandlers[event]?.(payload); });

const AT = '2026-11-23T10:00:00.000Z';
const inMinutes = (m: number) => new Date(Date.now() + m * 60_000).toISOString();

const line = (extra: object = {}) => ({
  optionId: 'o1', productId: 'pr1', name: 'Kitenge dress', optionLabel: 'S', cover: null, priceTzs: 45000, addedPriceTzs: 45000,
  quantity: 1, stockLeft: 2, flags: [] as string[], ...extra,
});
type Line = ReturnType<typeof line>;
const cartShop = (lines: Line[], extra: object = {}) => ({
  sellerId: 'u9', shopName: 'Neema Fashions', username: 'neema', avatarUrl: null, deliveryFeeTzs: 3000, pickupAvailable: true, lines,
  itemsTzs: lines.reduce((n, l) => n + l.priceTzs * l.quantity, 0), lineCount: lines.length, canCheckout: lines.every((l) => l.flags.length === 0),
  ...extra,
});
const product = {
  id: 'pr1', name: 'Kitenge dress', category: 'FASHION', description: 'Cotton', priceTzs: 45000, pickupAllowed: true, pickupAvailable: true,
  status: 'ACTIVE', hiddenReason: null, isMine: false, shopSuspended: false,
  photos: [{ id: 'm1', status: 'READY', blurhash: null, url: 'http://img/1.webp', thumbUrl: null, width: 1080, height: 1080 }],
  options: [{ id: 'o1', label: 'S', stock: 2 }, { id: 'o2', label: 'M', stock: 0 }],
  seller: { id: 'u9', username: 'neema', displayName: 'Neema', avatarUrl: null, isVerified: false, shopName: 'Neema Fashions', region: 'Arusha', deliveryFeeTzs: 3000 },
  createdAt: AT, updatedAt: AT,
};
const juma = { id: 'u7', username: 'juma', displayName: 'Juma', avatarUrl: null };
const order = (extra: object = {}) => ({
  id: 'or1', number: 1001, myRole: 'BUYER', status: 'AWAITING_PAYMENT', fulfilment: 'DELIVERY', flags: [] as string[],
  itemsTzs: 45000, deliveryTzs: 3000, totalTzs: 48000,
  address: { text: 'Mtaa wa Uhuru 12, Kariakoo', region: 'Dar es Salaam', landmark: null, lat: null, lng: null },
  phone: '+255754123456', note: null, paymentDueAt: inMinutes(30), paidAt: null, readyAt: null, sentAt: null, deliveredAt: null,
  completedAt: null, cancelledAt: null, cancelledBy: null, cancelReason: null, problemAt: null, problemDetails: null, refundedAt: null,
  createdAt: AT,
  items: [{ productId: 'pr1', optionId: 'o1', name: 'Kitenge dress', optionLabel: 'S', cover: null, priceTzs: 45000, quantity: 1 }],
  shop: { sellerId: 'u9', shopName: 'Neema Fashions', username: 'neema', avatarUrl: null, region: 'Arusha' },
  buyer: { id: 'u1', username: 'amina', displayName: 'Amina', avatarUrl: null },
  delivery: { status: 'UNASSIGNED', agent: null as typeof juma | null, agentIsSeller: false, assignedAt: null, collectedAt: null, startedAt: null,
    deliveredAt: null, failedAt: null, failReason: null },
  bill: { status: 'ISSUED', reference: 'KDL-1001', qrPayload: '00020101021226KDL1001', amountTzs: 48000 },
  handoverAvailable: false, lastSeq: 3, ...extra,
});
const payment = (extra: object = {}) => ({
  id: 'pa1', orderId: 'or1', orderNumber: 1001, orderStatus: 'AWAITING_PAYMENT', channel: 'MPESA', status: 'SENT', msisdn: '+255754123456',
  amountTzs: 48000, message: null, qrPayload: null, createdAt: AT, sentAt: new Date().toISOString(), expiresAt: inMinutes(3), settledAt: null,
  redirectUrl: null, ...extra,
});
const channels = {
  channels: [{ code: 'MPESA', name: 'M-Pesa', kind: 'PUSH' }, { code: 'CARD', name: 'Visa / Mastercard', kind: 'CARD' }, { code: 'QR', name: 'Scan to pay', kind: 'QR' }],
  testMode: false,
};
const paymentCard = (extra: object = {}) => ({
  id: 'pa1', orderId: 'or1', orderNumber: 1001, orderStatus: 'AWAITING_PAYMENT', flags: [] as string[], channel: 'MIXX', channelName: 'Mixx by Yas',
  kind: 'PUSH', status: 'SENT', msisdn: '255714123456', amountTzs: 48000, message: null, billReference: 'KDL-1001', receipt: null as string | null,
  shop: { sellerId: 'u9', shopName: 'Neema Fashions' }, buyer: null as typeof juma | null, createdAt: AT, sentAt: AT, expiresAt: inMinutes(3), settledAt: null,
  ...extra,
});
const event = (seq: number, kind: string, status: string, extra: object = {}) =>
  ({ seq, kind, status, actor: 'SYSTEM', note: null, data: null, at: AT, ...extra });

let requests: StubRequest[];
const sent = (method: string, path: string) => requests.filter((r) => r.method === method && r.path === path);
let state: {
  lines: Line[];
  order: ReturnType<typeof order>;
  payments: ReturnType<typeof payment>[];
  events: ReturnType<typeof event>[];
  seller: object;
  handover: (code: string) => object;
  agentShops: object[];
  history: ReturnType<typeof paymentCard>[];
  testMode: boolean;
  sales: object;
};

function api() {
  requests = stubApi((req) => {
    const p = req.path;
    if (p === '/api/v1/me') return json(200, me);
    if (p === '/api/v1/me/seller') return json(200, state.seller);
    if (p === '/api/v1/notifications/unread-count') return json(200, { count: 0 });
    if (p === '/api/v1/cart' && req.method === 'GET') {
      return json(200, { shops: state.lines.length ? [cartShop(state.lines)] : [], lineCount: state.lines.length });
    }
    const item = /^\/api\/v1\/cart\/items\/(.+)$/.exec(p);
    if (item && req.method === 'PUT') {
      const quantity = req.body.quantity as number;
      const known = state.lines.find((l) => l.optionId === item[1]);
      state.lines = quantity === 0 ? state.lines.filter((l) => l.optionId !== item[1])
        : known ? state.lines.map((l) => (l.optionId === item[1] ? { ...l, quantity, flags: [], addedPriceTzs: l.priceTzs } : l))
          : [...state.lines, line({ optionId: item[1], quantity })];
      return json(200, { optionId: item[1], quantity, lineCount: state.lines.length });
    }
    if (p === '/api/v1/products/pr1') return json(200, product);
    if (p === '/api/v1/payments/channels') return json(200, { ...channels, testMode: state.testMode });
    if (p === '/api/v1/payments') return json(200, { items: state.history, nextCursor: null });
    if (p === '/api/v1/checkout') return json(201, state.order);
    if (p === '/api/v1/orders' && req.method === 'GET') {
      return json(200, { items: [{ id: 'or1', number: 1001, status: state.order.status, fulfilment: state.order.fulfilment, flags: state.order.flags,
        totalTzs: 48000, itemCount: 1, firstItem: { name: 'Kitenge dress', optionLabel: 'S', cover: null, quantity: 1 }, shop: state.order.shop,
        buyer: state.order.buyer, deliveryStatus: state.order.delivery.status, createdAt: AT, paidAt: state.order.paidAt,
        paidChannel: state.order.paidAt ? 'MIXX' : null, paidChannelName: state.order.paidAt ? 'Mixx by Yas' : null }], nextCursor: null });
    }
    if (p === '/api/v1/orders/or1/receipt-link') return json(200, { path: '/api/v1/receipts/abc.def', expiresAt: inMinutes(10) });
    if (p === '/api/v1/me/sales') return json(200, state.sales);
    if (p === '/api/v1/orders/or1') return json(200, state.order);
    if (p === '/api/v1/orders/or1/events') {
      const after = Number(/after=(\d+)/.exec(req.url)?.[1] ?? 0);
      return json(200, { items: state.events.filter((e) => e.seq > after) });
    }
    if (p === '/api/v1/orders/or1/payments') return json(201, state.payments[sent('POST', p).length - 1] ?? state.payments.at(-1));
    const pay = /^\/api\/v1\/payments\/([^/]+)(\/check)?$/.exec(p);
    if (pay) return json(200, state.payments.find((x) => x.id === pay[1]) ?? state.payments.at(-1));
    if (p === '/api/v1/orders/or1/handover-code') return json(200, { code: '4821', locked: false });
    if (p === '/api/v1/deliveries/or1/handover') return json(200, state.handover(req.body.code as string));
    if (p.startsWith('/api/v1/orders/or1/') || p.startsWith('/api/v1/deliveries/or1/')) return json(200, state.order);
    if (p === '/api/v1/me/shop/agents' && req.method === 'GET') {
      return json(200, { items: [{ userId: 'u7', username: 'juma', displayName: 'Juma', avatarUrl: null, status: 'ACTIVE', invitedAt: AT, answeredAt: AT, openDeliveries: 0 }] });
    }
    if (p === '/api/v1/me/shop/agents') return json(201, { userId: 'u8', status: 'INVITED' });
    if (p === '/api/v1/me/agent-invites') return json(200, { items: state.agentShops });
    if (p.startsWith('/api/v1/me/agent-invites/')) return json(200, { sellerId: 'u9', status: 'ACTIVE' });
    if (p === '/api/v1/me/deliveries') {
      return json(200, { items: [{ orderId: 'or1', number: 1001, deliveryStatus: 'COLLECTED', orderStatus: 'SENT', shop: { sellerId: 'u9', shopName: 'Neema Fashions' },
        buyer: state.order.buyer, phone: '+255754123456', address: state.order.address, itemCount: 1, assignedAt: AT, updatedAt: AT }] });
    }
    return json(200, emptyPage);
  });
}

const approved = { isSeller: true, application: null, shop: { shopName: 'Neema Fashions', category: 'FASHION', region: 'Arusha', payoutNetwork: 'MPESA',
  payoutMsisdn: '+255712345678', deliveryFeeTzs: 3000, offersPickup: true, approvedAt: AT, suspended: false, suspendedReason: null } };

beforeEach(async () => {
  state = {
    lines: [], order: order(), payments: [payment()], events: [event(1, 'ORDER', 'AWAITING_PAYMENT', { actor: 'BUYER' })],
    seller: { isSeller: false, shop: null, application: null }, handover: () => ({ result: 'DELIVERED', triesLeft: null }), agentShops: [],
    history: [], testMode: false, sales: {},
  };
  api();
  await tokenStore.set('refresh-0-xxxxxxxxxxxxxxxx');
  useSession.setState({ status: 'signedIn', accessToken: 'access-0', user: { id: 'u1', username: 'amina' }, onboarding: false });
  useSettings.setState({ language: 'en', theme: 'system' });
  useHomeSection.setState({ section: 'posts' });
  useCheckoutMemory.getState().forget();
  resetPayIntents();
  resetOrderLive();
  hideToast();
  closeSheet();
  jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  // Alerts that ask first: answer with the button that goes ahead.
  jest.spyOn(Alert, 'alert').mockImplementation((_title, _body, buttons) => {
    buttons?.find((b) => b.style !== 'cancel')?.onPress?.();
  });
});

afterEach(() => jest.restoreAllMocks());

describe('Payments (§16.13)', () => {
  it('lists what you paid, filters it, shows the receipt, and updates live', async () => {
    state.history = [paymentCard({ status: 'SUCCEEDED', receipt: 'PAY-77XK', orderStatus: 'PAID', settledAt: AT }),
      paymentCard({ id: 'pa0', status: 'FAILED', channel: 'AIRTEL', channelName: 'Airtel Money', message: 'Insufficient balance' })];
    renderRouter(routes, { initialUrl: '/payments' });
    expect(await screen.findByTestId('payment-pa1')).toBeTruthy();
    expect(screen.getByText('Mixx by Yas · #1001 · Neema Fashions')).toBeTruthy();
    fireEvent.press(screen.getByTestId('payment-pa1'));
    expect(await screen.findByText('PAY-77XK')).toBeTruthy();
    expect(screen.getByText('KDL-1001')).toBeTruthy();
    expect(screen.queryByTestId('payment-continue')).toBeNull();
    await act(async () => closeSheet());

    fireEvent.press(screen.getByTestId('payments-notPaid'));
    await waitFor(() => expect(sent('GET', '/api/v1/payments').at(-1)!.url).toContain('status=FAILED%2CEXPIRED%2CSUPERSEDED'));

    const before = sent('GET', '/api/v1/payments').length;
    serverSends('payment.updated', { attemptId: 'pa9', orderId: 'or9', status: 'SUCCEEDED', message: null, seq: 5, at: AT });
    await waitFor(() => expect(sent('GET', '/api/v1/payments').length).toBeGreaterThan(before));
  });

  it('an unpaid one leads back to paying; an order opens only its payments', async () => {
    state.history = [paymentCard({ status: 'EXPIRED' })];
    renderRouter(routes, { initialUrl: '/payments?orderId=or1' });
    fireEvent.press(await screen.findByTestId('payment-pa1'));
    expect(sent('GET', '/api/v1/payments')[0]!.url).toContain('orderId=or1');
    fireEvent.press(await screen.findByTestId('payment-continue'));
    expect(await screen.findByTestId('pay-bill')).toBeTruthy();
  });

  it('My shop → Payments received: who paid and the receipt', async () => {
    state.seller = approved;
    state.history = [paymentCard({ status: 'SUCCEEDED', receipt: 'PAY-77XK', msisdn: null, buyer: juma })];
    renderRouter(routes, { initialUrl: '/my-shop' });
    fireEvent.press(await screen.findByTestId('shop-payments'));
    expect(await screen.findByText('Mixx by Yas · #1001 · Juma')).toBeTruthy();
    expect(sent('GET', '/api/v1/payments')[0]!.url).toContain('role=seller');
  });
});

describe('Cart (§16.8 steps 2–3)', () => {
  it('Add to cart puts the chosen option in; Buy now opens that shop\'s checkout without adding it twice', async () => {
    renderRouter(routes, { initialUrl: '/product/pr1' });
    fireEvent.press(await screen.findByTestId('product-add'));
    await waitFor(() => expect(sent('PUT', '/api/v1/cart/items/o1')).toHaveLength(1));
    expect(sent('PUT', '/api/v1/cart/items/o1')[0]!.body).toEqual({ quantity: 1 });
    expect(await screen.findByText('Added to your cart')).toBeTruthy();
    expect(await screen.findByLabelText('Cart, 1 item')).toBeTruthy();

    fireEvent.press(screen.getByTestId('product-buy'));
    expect(await screen.findByText('Checkout · Neema Fashions')).toBeTruthy();
    expect(sent('PUT', '/api/v1/cart/items/o1')).toHaveLength(1);
  });

  it('flags what changed and holds that shop\'s checkout until it is seen to', async () => {
    state.lines = [line({ addedPriceTzs: 40000, flags: ['PRICE_CHANGED'] }), line({ optionId: 'o9', name: 'Kanga', optionLabel: '', stockLeft: 0, flags: ['OUT_OF_STOCK'] })];
    renderRouter(routes, { initialUrl: '/cart' });
    expect(await screen.findByText('Price changed: was TSh 40,000, now TSh 45,000')).toBeTruthy();
    expect(screen.getByText('Out of stock')).toBeTruthy();
    expect(screen.getByTestId('cart-checkout-u9').props.accessibilityState).toMatchObject({ disabled: true });

    fireEvent.press(screen.getByTestId('cart-accept-o1'));
    await waitFor(() => expect(sent('PUT', '/api/v1/cart/items/o1')[0]?.body).toEqual({ quantity: 1 }));
    fireEvent.press(screen.getByTestId('cart-remove-o9'));
    await waitFor(() => expect(sent('PUT', '/api/v1/cart/items/o9')[0]?.body).toEqual({ quantity: 0 }));
    await waitFor(() => expect(screen.getByTestId('cart-checkout-u9').props.accessibilityState).toMatchObject({ disabled: false }));

    fireEvent.press(screen.getByTestId('cart-qty-o1-more'));
    await waitFor(() => expect(sent('PUT', '/api/v1/cart/items/o1').at(-1)?.body).toEqual({ quantity: 2 }));
  });
});

/** The pay screen of order or1: the bill first, then the channel chosen (or the one ready) and Pay. */
async function payFromBill(channel?: string) {
  renderRouter(routes, { initialUrl: '/order/or1/pay' });
  expect(await screen.findByTestId('pay-bill')).toBeTruthy();
  if (channel) fireEvent.press(screen.getByTestId(`pay-channel-${channel}`));
  fireEvent.press(screen.getByTestId('pay-start'));
}

describe('Checkout and Pay (§16.8 steps 4–5)', () => {
  it('places the order, shows the bill, prompts the phone on Pay, and shows Paid when the live events say so', async () => {
    state.lines = [line()];
    renderRouter(routes, { initialUrl: '/checkout/u9' });
    fireEvent.changeText(await screen.findByTestId('checkout-address'), 'Mtaa wa Uhuru 12, Kariakoo');
    fireEvent.changeText(screen.getByTestId('checkout-phone'), '0754 123 456');
    expect(screen.queryByTestId('pay-channel-MPESA')).toBeNull(); // how to pay is chosen on the bill
    // Said where it is typed: who gets the name, phone and address (design §17).
    expect(screen.getByTestId('checkout-shared')).toHaveTextContent('Your name, phone number and address go to the shop and its delivery agent, only for this order.');
    expect(screen.getByText('Continue to pay')).toBeTruthy();
    fireEvent.press(screen.getByTestId('checkout-pay'));

    await waitFor(() => expect(sent('POST', '/api/v1/checkout')).toHaveLength(1));
    const [placed] = sent('POST', '/api/v1/checkout');
    expect(placed!.body).toEqual({ sellerId: 'u9', fulfilment: 'DELIVERY', phone: '+255754123456', address: { text: 'Mtaa wa Uhuru 12, Kariakoo' } });
    expect(placed!.headers['idempotency-key']).toMatch(/^checkout-/);

    // The bill, and nothing sent until Pay
    expect(await screen.findByTestId('pay-bill')).toBeTruthy();
    expect(screen.getByTestId('pay-bill-number').props.children).toBe('KDL-1001');
    expect(screen.getByTestId('pay-bill-total').props.children).toBe('TSh 48,000');
    expect(screen.getByText('Kitenge dress · S × 1')).toBeTruthy();
    expect(screen.queryByText(/Test mode/)).toBeNull();
    expect(screen.getByTestId('pay-msisdn').props.value).toBe('0754 123 456');
    expect(sent('POST', '/api/v1/orders/or1/payments')).toHaveLength(0);
    fireEvent.press(screen.getByTestId('pay-start'));

    await waitFor(() => expect(sent('POST', '/api/v1/orders/or1/payments')).toHaveLength(1));
    const [started] = sent('POST', '/api/v1/orders/or1/payments');
    expect(started!.body).toEqual({ channel: 'MPESA', msisdn: '+255754123456' });
    expect(started!.headers['idempotency-key']).toMatch(/^pay-/);
    expect(await screen.findByText('Check your phone')).toBeTruthy();
    expect(screen.getByText(/to 0754 123 456 for TSh 48,000/)).toBeTruthy();
    expect(screen.getByTestId('pay-detail').props.children).toMatch(/^[23]:\d\d left to answer$/);

    state.payments = [payment({ status: 'SUCCEEDED' })];
    state.order = order({ status: 'PAID', lastSeq: 6 });
    serverSends('payment.updated', { attemptId: 'pa1', orderId: 'or1', status: 'SUCCEEDED', message: null, seq: 5, at: AT });
    serverSends('order.updated', { orderId: 'or1', number: 1001, status: 'PAID', flags: [], seq: 6, at: AT });
    expect(await screen.findByText('Order placed')).toBeTruthy();
    expect(screen.getByText('Order #1001 · 1 item · TSh 48,000 · Paid')).toBeTruthy();
    expect(useCheckoutMemory.getState()).toMatchObject({ phone: '0754 123 456', channel: 'MPESA' });
  });

  it('a declined push: no money taken, cart saved, the gateway\'s words; Try again sends a new request', async () => {
    await payFromBill();
    expect(await screen.findByText('Check your phone')).toBeTruthy();

    state.payments = [payment({ status: 'FAILED', message: 'Insufficient balance' }), payment({ id: 'pa2' })];
    serverSends('payment.updated', { attemptId: 'pa1', orderId: 'or1', status: 'FAILED', message: 'Insufficient balance', seq: 5, at: AT });
    expect(await screen.findByText("Your payment didn't go through")).toBeTruthy();
    expect(screen.getByText('No money was taken, and your cart is saved.')).toBeTruthy();
    expect(screen.getByText('Insufficient balance')).toBeTruthy();

    fireEvent.press(screen.getByTestId('pay-again'));
    await waitFor(() => expect(sent('POST', '/api/v1/orders/or1/payments')).toHaveLength(2));
    const [first, second] = sent('POST', '/api/v1/orders/or1/payments');
    expect(second!.headers['idempotency-key']).not.toBe(first!.headers['idempotency-key']);
    expect(await screen.findByText('Check your phone')).toBeTruthy();
  });

  it('a push nobody answered: No answer in time, then Change payment method offers the channels', async () => {
    await payFromBill();
    expect(await screen.findByText('Check your phone')).toBeTruthy();
    state.payments = [payment({ status: 'EXPIRED' })];
    serverSends('payment.updated', { attemptId: 'pa1', orderId: 'or1', status: 'EXPIRED', message: null, seq: 5, at: AT });
    expect(await screen.findByText('No answer in time')).toBeTruthy();
    expect(screen.queryByText(/No money was taken/)).toBeNull(); // nobody knows that yet
    fireEvent.press(screen.getByTestId('pay-check'));
    await waitFor(() => expect(sent('POST', '/api/v1/payments/pa1/check')).toHaveLength(1));
    fireEvent.press(screen.getByTestId('pay-change'));
    expect(await screen.findByTestId('pay-channel-CARD')).toBeTruthy();
    expect(screen.getByTestId('pay-msisdn').props.value).toBe('0754 123 456');
  });

  it('the app was closed while the prompt waited: Pay carries on with that payment, and offers no second one', async () => {
    state.history = [paymentCard()];
    state.payments = [payment({ channel: 'MIXX' })];
    renderRouter(routes, { initialUrl: '/order/or1/pay' });
    expect(await screen.findByText('Check your phone')).toBeTruthy();
    expect(screen.queryByTestId('pay-start')).toBeNull();
    expect(sent('POST', '/api/v1/orders/or1/payments')).toHaveLength(0);
  });

  it('a payment Kidili is checking is shown as that when Pay is opened again; a failed one lets you pay', async () => {
    state.history = [paymentCard({ status: 'HELD' })];
    state.payments = [payment({ status: 'HELD' })];
    renderRouter(routes, { initialUrl: '/order/or1/pay' });
    expect(await screen.findByText('Kidili is checking this payment')).toBeTruthy();
    expect(screen.queryByTestId('pay-start')).toBeNull();
  });

  it('a failed payment from before: Pay shows the bill', async () => {
    state.history = [paymentCard({ status: 'FAILED' })];
    renderRouter(routes, { initialUrl: '/order/or1/pay' });
    expect(await screen.findByTestId('pay-start')).toBeTruthy();
  });

  it('test mode says plainly that nothing reaches the phone', async () => {
    state.testMode = true;
    await payFromBill();
    expect(await screen.findByText('Test payment')).toBeTruthy();
    expect(screen.getByText(/no payment request is sent to any phone/)).toBeTruthy();
    expect(screen.queryByText('Check your phone')).toBeNull();
  });

  it('back online after missing the events: catches up from the last seq it had', async () => {
    await payFromBill();
    expect(await screen.findByText('Check your phone')).toBeTruthy();

    state.payments = [payment({ status: 'SUCCEEDED' })];
    state.order = order({ status: 'PAID', lastSeq: 6 });
    state.events = [...state.events, event(5, 'PAYMENT', 'SUCCEEDED', { data: { attemptId: 'pa1' } }), event(6, 'ORDER', 'PAID')];
    serverSends('connect');
    await waitFor(() => expect(requests.some((r) => r.path === '/api/v1/orders/or1/events' && r.url.includes('after=3'))).toBe(true));
    expect(await screen.findByText('Order placed')).toBeTruthy();
  });

  it('with no live connection at all, the 5-second check still finds the result', async () => {
    await payFromBill();
    expect(await screen.findByText('Check your phone')).toBeTruthy();
    state.payments = [payment({ status: 'FAILED', message: null })];
    expect(await screen.findByText("Your payment didn't go through", {}, { timeout: 8000 })).toBeTruthy();
  });

  it('waits for the bill, shows it when the order says it is ready, and pays only on Pay', async () => {
    state.order = order({ bill: { status: 'PENDING', reference: 'KDL-1001', qrPayload: null, amountTzs: 48000 } });
    setPayIntent('or1', { channel: 'MPESA', msisdn: '+255754123456' });
    renderRouter(routes, { initialUrl: '/order/or1/pay' });
    expect(await screen.findByText('Getting your payment ready…')).toBeTruthy();
    expect(sent('POST', '/api/v1/orders/or1/payments')).toHaveLength(0);

    state.order = order({ lastSeq: 4 });
    serverSends('order.updated', { orderId: 'or1', number: 1001, status: 'AWAITING_PAYMENT', flags: [], seq: 4, at: AT });
    expect(await screen.findByTestId('pay-bill')).toBeTruthy();
    expect(sent('POST', '/api/v1/orders/or1/payments')).toHaveLength(0);
    fireEvent.press(screen.getByTestId('pay-start'));
    expect(await screen.findByText('Check your phone')).toBeTruthy();
    expect(sent('POST', '/api/v1/orders/or1/payments')).toHaveLength(1);
  });

  it('card: opens the gateway\'s page; I\'ve paid asks the gateway; the way back lands on Paid', async () => {
    state.payments = [payment({ channel: 'CARD', msisdn: null, expiresAt: inMinutes(30), redirectUrl: 'https://gateway.test/card/abc' })];
    await payFromBill('CARD');
    expect(await screen.findByText('Opening the card page…')).toBeTruthy();
    expect(Linking.openURL).toHaveBeenCalledWith('https://gateway.test/card/abc');
    fireEvent.press(screen.getByTestId('pay-check'));
    await waitFor(() => expect(sent('POST', '/api/v1/payments/pa1/check')).toHaveLength(1));
  });

  it('the card page\'s way back (jamiiair://pay/<attempt>) checks the payment and shows the order paid', async () => {
    state.payments = [payment({ channel: 'CARD', status: 'SUCCEEDED' })];
    state.order = order({ status: 'PAID' });
    renderRouter(routes, { initialUrl: '/pay/pa1' });
    expect(await screen.findByText('Order placed')).toBeTruthy();
    expect(sent('POST', '/api/v1/payments/pa1/check')).toHaveLength(1);
  });

  it('QR: shows the code to scan and waits', async () => {
    state.payments = [payment({ channel: 'QR', msisdn: null, qrPayload: '00020101021226KDL1001' })];
    await payFromBill('QR');
    expect(await screen.findByLabelText('QR code to pay order #1001')).toBeTruthy();
    expect(screen.getByText('Waiting for your payment')).toBeTruthy();
    expect(sent('POST', '/api/v1/orders/or1/payments')[0]!.body).toEqual({ channel: 'QR' });
  });
});

describe('My orders and Order (§16.8 step 6)', () => {
  it('lists the order; its page shows the handover code, the timeline, and I received it completes it', async () => {
    state.order = order({ status: 'DELIVERED', handoverAvailable: true, paidAt: AT,
      delivery: { ...order().delivery, status: 'DELIVERED', agent: juma, assignedAt: AT } });
    state.events = [event(1, 'ORDER', 'AWAITING_PAYMENT'), event(2, 'PAYMENT', 'BILL_ISSUED'), event(3, 'ORDER', 'PAID'),
      event(4, 'DELIVERY', 'ASSIGNED'), event(5, 'ORDER', 'DELIVERED')];
    renderRouter(routes, { initialUrl: '/orders' });
    fireEvent.press(await screen.findByTestId('order-or1'));
    expect(await screen.findByText('4821')).toBeTruthy();
    expect(screen.getByText('Give this code to the delivery agent when you have your order in your hands.')).toBeTruthy();
    const timeline = within(await screen.findByTestId('order-timeline'));
    expect(timeline.getByText('Order placed')).toBeTruthy();
    expect(timeline.getByText('Agent assigned')).toBeTruthy();
    expect(timeline.queryByText(/BILL_ISSUED/)).toBeNull();
    expect(screen.getByText('Juma')).toBeTruthy();

    fireEvent.press(screen.getByTestId('order-received'));
    await waitFor(() => expect(sent('POST', '/api/v1/orders/or1/received')).toHaveLength(1));
  });

  it('a seller-cancelled order says the shop owes a refund, and why', async () => {
    state.order = order({ status: 'CANCELLED', cancelledBy: 'SELLER', cancelReason: 'Sold out in the shop', flags: ['REFUND_OWED'] });
    renderRouter(routes, { initialUrl: '/order/or1' });
    expect(await screen.findByText('The shop cancelled this order')).toBeTruthy();
    expect(screen.getByText(/owes you a refund of TSh 48,000.*Reason: Sold out in the shop/)).toBeTruthy();
  });

  it('an unpaid order can be paid or cancelled', async () => {
    renderRouter(routes, { initialUrl: '/order/or1' });
    expect(await screen.findByText("This order isn't paid yet")).toBeTruthy();
    fireEvent.press(screen.getByTestId('order-cancel'));
    await waitFor(() => expect(sent('POST', '/api/v1/orders/or1/cancel')).toHaveLength(1));
  });
});

describe('My shop → Orders and Delivery agents (§16.9 steps 3, 5)', () => {
  it('My shop links to Orders; a paid order is assigned to an agent from the list', async () => {
    state.seller = approved;
    state.order = order({ myRole: 'SELLER', status: 'PAID' });
    renderRouter(routes, { initialUrl: '/my-shop' });
    expect(await screen.findByText('1 order to send')).toBeTruthy();
    fireEvent.press(screen.getByTestId('shop-orders'));
    fireEvent.press(await screen.findByTestId('order-or1'));
    expect(await screen.findByText('Buyer')).toBeTruthy();
    expect(screen.getByTestId('order-address')).toBeTruthy();

    fireEvent.press(screen.getByTestId('order-assign'));
    await waitFor(() => expect(screen.getByTestId('sheet')).toBeTruthy());
    pressSheet('Juma (@juma)');
    await waitFor(() => expect(sent('POST', '/api/v1/orders/or1/assign')).toHaveLength(1));
    expect(sent('POST', '/api/v1/orders/or1/assign')[0]!.body).toEqual({ agentId: 'u7' });
  });

  it('a pick-up order: Ready for pick-up, then the buyer\'s code at the shop', async () => {
    state.seller = approved;
    state.order = order({ myRole: 'SELLER', status: 'PAID', fulfilment: 'PICKUP', deliveryTzs: 0, totalTzs: 45000, address: null });
    renderRouter(routes, { initialUrl: '/order/or1' });
    fireEvent.press(await screen.findByTestId('order-ready'));
    await waitFor(() => expect(sent('POST', '/api/v1/orders/or1/ready')).toHaveLength(1));
    fireEvent.press(screen.getByTestId('order-enter-code'));
    fireEvent.changeText(await screen.findByTestId('order-code-input'), '48a21');
    expect(screen.getByTestId('order-code-input').props.value).toBe('4821');
    fireEvent.press(screen.getByTestId('order-code-submit'));
    await waitFor(() => expect(sent('POST', '/api/v1/deliveries/or1/handover')[0]?.body).toEqual({ code: '4821' }));
  });

  it('adds a delivery agent by username', async () => {
    renderRouter(routes, { initialUrl: '/shop-agents' });
    expect(await screen.findByText('Your agents (1 of 20)')).toBeTruthy();
    fireEvent.changeText(screen.getByTestId('agents-username'), '@baraka');
    fireEvent.press(screen.getByTestId('agents-add'));
    await waitFor(() => expect(sent('POST', '/api/v1/me/shop/agents')[0]?.body).toEqual({ username: 'baraka' }));
    expect(await screen.findByText('@baraka was asked to deliver for your shop')).toBeTruthy();
  });
});

describe('Deliveries (§16.9 step 6)', () => {
  it('accepts a shop\'s invitation; a wrong code says how many tries are left, the right one delivers', async () => {
    state.agentShops = [{ sellerId: 'u9', shopName: 'Neema Fashions', username: 'neema', avatarUrl: null, status: 'INVITED', invitedAt: AT, answeredAt: null }];
    state.order = order({ myRole: 'AGENT', status: 'SENT', delivery: { ...order().delivery, status: 'COLLECTED', agent: { ...me, id: 'u1' } } });
    state.handover = (code) => (code === '4821' ? { result: 'DELIVERED', triesLeft: null } : { result: 'WRONG_CODE', triesLeft: 1 });
    renderRouter(routes, { initialUrl: '/deliveries' });
    expect(await screen.findByText('Neema Fashions asked you to deliver their orders.')).toBeTruthy();
    fireEvent.press(screen.getByTestId('invite-accept-u9'));
    await waitFor(() => expect(sent('POST', '/api/v1/me/agent-invites/u9/accept')).toHaveLength(1));

    fireEvent.press(await screen.findByTestId('delivery-or1'));
    expect(await screen.findByTestId('order-maps')).toBeTruthy();
    expect(screen.getByLabelText('Call Amina')).toBeTruthy();
    fireEvent.press(screen.getByTestId('delivery-code'));
    fireEvent.changeText(await screen.findByTestId('order-code-input'), '1111');
    fireEvent.press(screen.getByTestId('order-code-submit'));
    expect(await screen.findByText("That code isn't right. 1 try left.")).toBeTruthy();
    fireEvent.changeText(screen.getByTestId('order-code-input'), '4821');
    fireEvent.press(screen.getByTestId('order-code-submit'));
    expect(await screen.findByText('Delivered')).toBeTruthy();
  });
});

describe('Links, notifications and the QR code', () => {
  it('an order notification opens the order; an agent invitation opens Deliveries', () => {
    expect(notificationPath({ type: 'ORDER_SENT', orderId: 'or1' })).toBe('/order/or1');
    expect(notificationPath({ type: 'AGENT_INVITED', orderId: null })).toBe('/deliveries');
  });

  it('the card page\'s way back is an app link', () => {
    expect(linkTarget('jamiiair://pay/0b5e7e4c-1d2f-4a8b-9c3d-2e1f0a9b8c7d')).toBe('/pay/0b5e7e4c-1d2f-4a8b-9c3d-2e1f0a9b8c7d');
    expect(linkTarget('jamiiair://pay')).toBe('/orders');
  });

  it('draws a QR code with its quiet zone', () => {
    const { d, side } = qrPath('KDL-1001');
    expect(side).toBe(21 + 8);
    expect(d.startsWith('M4 4h1v1h-1z')).toBe(true); // the finder pattern's corner
  });
});

describe('Receipts, sales and transactions (K6 P8)', () => {
  const paidOrder = () => order({ status: 'PAID', paidAt: AT, bill: { status: 'PAID', reference: 'KDL-1001', qrPayload: null, amountTzs: 48000 } });

  it('a paid order opens its receipt; Download asks for a link and opens it; Share sends the text', async () => {
    state.order = paidOrder();
    state.history = [paymentCard({ status: 'SUCCEEDED', receipt: 'AZM77', orderStatus: 'PAID', settledAt: AT })];
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });
    renderRouter(routes, { initialUrl: '/order/or1' });
    fireEvent.press(await screen.findByTestId('order-receipt'));
    expect(await screen.findByTestId('receipt')).toBeTruthy();
    expect(screen.getByText('KDL-1001')).toBeTruthy();
    expect(screen.getByText('Amina (@amina)')).toBeTruthy();
    expect(screen.getByText('AZM77')).toBeTruthy();
    expect(screen.getByText('0714 •••456')).toBeTruthy();
    expect(screen.getByTestId('receipt-total')).toHaveTextContent('TSh 48,000');
    expect(sent('GET', '/api/v1/payments')[0]!.url).toContain('status=SUCCEEDED');

    fireEvent.press(screen.getByTestId('receipt-download'));
    await waitFor(() => expect(Linking.openURL).toHaveBeenCalledWith(expect.stringMatching(/\/api\/v1\/receipts\/abc\.def$/)));
    expect(sent('POST', '/api/v1/orders/or1/receipt-link')[0]!.body).toEqual({ lang: 'en' });

    fireEvent.press(screen.getByTestId('receipt-share'));
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('Kidili receipt KDL-1001') }));
    const message = (share.mock.calls[0]![0] as { message: string }).message;
    expect(message).toContain('1 × Kitenge dress (S): TSh 45,000');
    expect(message).toContain('Total: TSh 48,000');
  });

  it('an unpaid order has no receipt yet', async () => {
    renderRouter(routes, { initialUrl: '/order/or1/receipt' });
    expect(await screen.findByText('The receipt is ready once the order is paid.')).toBeTruthy();
    expect(sent('POST', '/api/v1/orders/or1/receipt-link')).toHaveLength(0);
  });

  it('a paid payment opens its receipt', async () => {
    state.order = paidOrder();
    state.history = [paymentCard({ status: 'SUCCEEDED', receipt: 'AZM77', orderStatus: 'PAID', settledAt: AT })];
    renderRouter(routes, { initialUrl: '/payments' });
    fireEvent.press(await screen.findByTestId('payment-pa1'));
    fireEvent.press(await screen.findByTestId('payment-receipt'));
    expect(await screen.findByTestId('receipt')).toBeTruthy();
  });

  it('My orders shows where the delivery is', async () => {
    state.order = order({ status: 'SENT', paidAt: AT, delivery: { ...order().delivery, status: 'COLLECTED' } });
    renderRouter(routes, { initialUrl: '/orders' });
    expect(await screen.findByText('On the way · Collected from the shop')).toBeTruthy();
  });

  it('Transactions: an unpaid order shows at once with the buyer name; filters go to the API', async () => {
    state.seller = approved;
    state.order = order({ myRole: 'SELLER', bill: null, buyer: juma });
    renderRouter(routes, { initialUrl: '/my-shop' });
    fireEvent.press(await screen.findByTestId('shop-transactions'));
    expect(await screen.findByText('#1001 · Juma')).toBeTruthy();
    expect(within(screen.getByTestId('order-or1')).getByText('Waiting for payment')).toBeTruthy();
    fireEvent.press(screen.getByTestId('transactions-waiting'));
    await waitFor(() => expect(sent('GET', '/api/v1/orders').some((r) => r.url.includes('status=AWAITING_PAYMENT'))).toBe(true));

    // The seller's order page says not to send anything yet.
    fireEvent.press(await screen.findByTestId('order-or1'));
    expect(await screen.findByTestId('order-seller-unpaid')).toBeTruthy();
  });

  it('Transactions for one day, and paid ones say how', async () => {
    state.seller = approved;
    state.order = order({ myRole: 'SELLER', status: 'PAID', paidAt: AT, bill: null, buyer: juma });
    renderRouter(routes, { initialUrl: '/shop-transactions?from=2026-11-23&to=2026-11-23' });
    expect(await screen.findByText('Paid · Paid with Mixx by Yas')).toBeTruthy();
    const url = sent('GET', '/api/v1/orders')[0]!.url;
    expect(url).toContain('role=seller');
    expect(url).toContain('from=2026-11-23');
    expect(url).toContain('to=2026-11-23');
    fireEvent.press(screen.getByTestId('transactions-all-days'));
    await waitFor(() => expect(sent('GET', '/api/v1/orders').some((r) => !r.url.includes('from='))).toBe(true));
  });

  it('Sales summary: the money and orders for 7 days; Today asks again; a day opens its transactions', async () => {
    state.seller = approved;
    const day = (d: string, receivedTzs: number, ordersPaid: number, ordersPlaced: number) =>
      ({ day: d, receivedTzs, ordersPaid, ordersPlaced, payments: ordersPaid, ordersCancelled: 0, ordersDelivered: 0 });
    state.sales = { from: '2026-11-17', to: '2026-11-23',
      totals: { receivedTzs: 96000, ordersPaid: 2, ordersPlaced: 3, payments: 2, ordersCancelled: 1, ordersDelivered: 1 },
      days: [day('2026-11-23', 48000, 1, 2), day('2026-11-22', 0, 0, 0), day('2026-11-21', 48000, 1, 1)] };
    renderRouter(routes, { initialUrl: '/my-shop' });
    fireEvent.press(await screen.findByTestId('shop-sales'));
    expect(await screen.findByTestId('sales-received')).toHaveTextContent('TSh 96,000');
    expect(within(screen.getByTestId('sales-placed')).getByText('3')).toBeTruthy();
    expect(screen.getByText('1 paid · 2 placed')).toBeTruthy();
    expect(screen.getByText('No orders')).toBeTruthy();
    expect(sent('GET', '/api/v1/me/sales')[0]!.url).toMatch(/from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}/);

    fireEvent.press(screen.getByTestId('sales-range-today'));
    await waitFor(() => expect(sent('GET', '/api/v1/me/sales').length).toBeGreaterThan(1));
    const today = /from=([\d-]+)&to=([\d-]+)/.exec(sent('GET', '/api/v1/me/sales').at(-1)!.url)!;
    expect(today[1]).toBe(today[2]);

    fireEvent.press(await screen.findByTestId('sales-day-2026-11-23'));
    await waitFor(() => expect(sent('GET', '/api/v1/orders').some((r) => r.url.includes('from=2026-11-23') && r.url.includes('to=2026-11-23'))).toBe(true));
  });
});
