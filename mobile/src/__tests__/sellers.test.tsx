// Kidili K6a against a stubbed API: selling (App Flow §16.9; BR-SH-02/03). Apply to sell from the
// Create menu (K6a.2: signing in to Lipa first, the form filled from Lipa with the name and NIDA
// number locked, Lipa without them, signing in again; then the private ID photo upload and the
// exact request), the application in review, a rejection with its reason and Apply again, My shop
// (delivery fee, pick-up, a suspension), the profile's shop card and menu row, and the seller
// decisions in Activity.
import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { localPhone, toLipaCode, toMsisdn, toNida } from '@/api/sellers';
import { tokenStore } from '@/auth/tokenStore';
import { closeSheet } from '@/components/Sheet';
import { hideToast } from '@/components/Toast';
import { uploadImage } from '@/media/upload';
import { useSession } from '@/stores/session';
import { useSettings } from '@/stores/settings';
import { emptyPage, json, me, type StubRequest, stubApi } from '@/test/api';
import { routes } from '@/test/routes';

jest.mock('@expo-google-fonts/nunito', () => ({ useFonts: () => [true], Nunito_800ExtraBold: 1 }));
jest.mock('@/auth/tokenStore', () => jest.requireActual('@/test/memoryTokenStore'));

jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: false, assets: [{ uri: 'file:///id.jpg', width: 3000, height: 2000 }] })),
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchCameraAsync: jest.fn(async () => ({ canceled: false, assets: [{ uri: 'file:///id.jpg', width: 3000, height: 2000 }] })),
}));
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: () => {
      const context = {
        resize: () => context,
        crop: () => context,
        renderAsync: async () => ({ width: 2048, height: 1365, saveAsync: async () => ({ uri: 'file:///id-small.jpg', width: 2048, height: 1365 }) }),
      };
      return context;
    },
  },
}));
// The upload itself is covered by src/media/upload.test.ts; here it simply succeeds.
jest.mock('@/media/upload', () => ({
  ...jest.requireActual('@/media/upload'),
  uploadImage: jest.fn(async () => 'id-media-1'),
}));

const application = (status: 'PENDING' | 'REJECTED' | 'APPROVED', extra: object = {}) => ({
  id: 'app1', status, shopName: 'Mama Lishe Kitchen', reason: null, appliedAt: '2026-11-03T08:00:00.000Z', reviewedAt: null, ...extra,
});
const shop = (extra: object = {}) => ({
  shopName: 'Mama Lishe Kitchen', category: 'FOOD', region: 'Arusha', payoutNetwork: 'MPESA', payoutMsisdn: '+255712345678',
  deliveryFeeTzs: 3000, offersPickup: false, approvedAt: '2026-11-04T08:00:00.000Z', suspended: false, suspendedReason: null, ...extra,
});
const none = { isSeller: false, shop: null, application: null };
/** What Lipa gave for the sample account, as the API passes it on. */
const LIPA = {
  merchantToken: 'mt-1', expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(), lipaCode: '30400227', lipaName: 'TJ NAFAKA',
  legalName: 'THERESIA JOHN NGASSA', nidaLast4: '0111', region: null, payoutNetwork: 'MPESA', payoutMsisdn: '+255754000111',
};
const failure = (status: number, code: string) => json(status, { error: { code, message: code }, requestId: 'r1' });

let requests: StubRequest[];
let mine: object;
let lipa: object;
/** An error the next application gets instead of 201. */
let applyFails: string | null;
const sent = (method: string, path: string) => requests.filter((r) => r.method === method && r.path === path);

function api(state: object = none, notifications: object[] = [], merchant: object = LIPA) {
  mine = state;
  lipa = merchant;
  applyFails = null;
  requests = stubApi((req) => {
    if (req.path === '/api/v1/sellers/merchant-check') {
      if (req.body.lipaCode === '99999999') return failure(503, 'MERCHANT_UNAVAILABLE');
      return req.body.passphrase === 'right' ? json(200, lipa) : failure(422, 'MERCHANT_LOGIN_FAILED');
    }
    if (req.path === '/api/v1/me') return json(200, me);
    if (req.path === '/api/v1/me/seller' && req.method === 'GET') return json(200, mine);
    if (req.path === '/api/v1/me/seller' && req.method === 'PATCH') {
      return json(200, { deliveryFeeTzs: req.body.deliveryFeeTzs ?? 3000, offersPickup: req.body.offersPickup ?? false });
    }
    if (req.path === '/api/v1/sellers/applications') {
      if (applyFails) { const code = applyFails; applyFails = null; return failure(422, code); }
      mine = { isSeller: false, shop: null, application: application('PENDING', { shopName: req.body.shopName }) };
      return json(201, mine);
    }
    if (req.path === '/api/v1/notifications') return json(200, { items: notifications, nextCursor: null });
    if (req.path === '/api/v1/notifications/unread-count') return json(200, { count: 0 });
    return json(200, emptyPage);
  });
}

beforeEach(async () => {
  api();
  jest.mocked(uploadImage).mockClear();
  await tokenStore.set('refresh-0-xxxxxxxxxxxxxxxx');
  useSession.setState({ status: 'signedIn', accessToken: 'access-0', user: { id: 'u1', username: 'amina' }, onboarding: false });
  useSettings.setState({ language: 'en', theme: 'system' });
  hideToast();
  closeSheet();
});

/** Apply to sell, step one, with the right password; resolves once the form is open. */
async function signInToLipa() {
  expect(await screen.findByText('Your Lipa account')).toBeTruthy();
  fireEvent.changeText(screen.getByTestId('seller-lipa-code'), '30400227');
  fireEvent.changeText(screen.getByTestId('seller-lipa-password'), 'right');
  fireEvent.press(screen.getByTestId('seller-lipa-continue'));
  expect(await screen.findByText('Seller rules')).toBeTruthy();
}

function fillShop() {
  fireEvent.changeText(screen.getByTestId('seller-shop-name'), 'Mama Lishe Kitchen');
  fireEvent.press(screen.getByTestId('seller-category-FOOD'));
  fireEvent.changeText(screen.getByTestId('seller-region'), 'Arusha');
  fireEvent.press(screen.getByTestId('seller-network-MIXX'));
  fireEvent.changeText(screen.getByTestId('seller-phone'), '0712 345 678');
}

async function sendApplication() {
  fireEvent.press(screen.getByTestId('seller-id-library'));
  expect(await screen.findByText('ID photo added')).toBeTruthy();
  fireEvent.press(screen.getByRole('checkbox', { name: /I accept the seller rules/ }));
  await waitFor(() => expect(screen.getByTestId('seller-send').props.accessibilityState).toMatchObject({ disabled: false }));
  fireEvent.press(screen.getByTestId('seller-send'));
  expect(await screen.findByText('Application in review')).toBeTruthy();
}

describe('Apply to sell (§16.9 step 1)', () => {
  it('+ → Sell a product opens the form; Send application uploads the ID privately and shows the review', async () => {
    renderRouter(routes, { initialUrl: '/' });
    await screen.findByText("It's quiet here, for now");
    fireEvent.press(screen.getByTestId('tab-create'));
    fireEvent.press(await screen.findByTestId('create-sell'));

    // Step one: the Lipa account. A wrong password says so; the right one opens the form.
    expect(await screen.findByText('Your Lipa account')).toBeTruthy();
    expect(screen.getByLabelText('Step 1 of 3: Apply')).toBeTruthy();
    expect(screen.queryByText('Seller rules')).toBeNull();
    expect(screen.getByTestId('seller-lipa-continue').props.accessibilityState).toMatchObject({ disabled: true });
    fireEvent.changeText(screen.getByTestId('seller-lipa-code'), '304 002 27');
    fireEvent.changeText(screen.getByTestId('seller-lipa-password'), 'wrong');
    fireEvent.press(screen.getByTestId('seller-lipa-continue'));
    expect(await screen.findByText("That Lipa code and password don't match. Check them and try again.")).toBeTruthy();
    fireEvent.changeText(screen.getByTestId('seller-lipa-password'), 'right');
    fireEvent.press(screen.getByTestId('seller-lipa-continue'));

    expect(await screen.findByText('Seller rules')).toBeTruthy();
    expect(sent('POST', '/api/v1/sellers/merchant-check').map((r) => r.body)).toEqual([
      { lipaCode: '30400227', passphrase: 'wrong' }, { lipaCode: '30400227', passphrase: 'right' },
    ]);
    // Filled from Lipa: the shop name, the payout network and number; the name and NIDA number locked.
    expect(screen.getByText('Lipa code 30400227')).toBeTruthy();
    expect(screen.getByTestId('seller-shop-name').props.value).toBe('TJ NAFAKA');
    expect(screen.getByTestId('seller-network-MPESA').props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByTestId('seller-phone').props.value).toBe('0754 000 111');
    expect(screen.getByLabelText('Your name as it is on your ID: THERESIA JOHN NGASSA')).toBeTruthy();
    expect(screen.getByLabelText('NIDA number: Ends in 0111')).toBeTruthy();
    expect(screen.queryByTestId('seller-legal-name')).toBeNull();
    expect(screen.queryByTestId('seller-nida')).toBeNull();
    const send = screen.getByTestId('seller-send');
    expect(send.props.accessibilityState).toMatchObject({ disabled: true });

    fireEvent.changeText(screen.getByTestId('seller-shop-name'), '  Mama Lishe Kitchen ');
    fireEvent.press(screen.getByTestId('seller-category-FOOD'));
    fireEvent.changeText(screen.getByTestId('seller-about'), 'Pilau and chapati, delivered in Arusha');
    fireEvent.changeText(screen.getByTestId('seller-region'), 'Arusha');
    fireEvent.changeText(screen.getByTestId('seller-phone'), '0712 345');
    fireEvent(screen.getByTestId('seller-phone'), 'blur');
    expect(screen.getByText('Enter a Tanzanian mobile number, like 0712 345 678.')).toBeTruthy();
    fireEvent.changeText(screen.getByTestId('seller-phone'), '0712 345 678');
    expect(screen.queryByText('Enter a Tanzanian mobile number, like 0712 345 678.')).toBeNull();
    fireEvent.press(screen.getByTestId('seller-id-library'));
    expect(await screen.findByText('ID photo added')).toBeTruthy();
    expect(send.props.accessibilityState).toMatchObject({ disabled: true }); // the rules are not accepted yet
    fireEvent.press(screen.getByRole('checkbox', { name: /I accept the seller rules/ }));
    await waitFor(() => expect(screen.getByTestId('seller-send').props.accessibilityState).toMatchObject({ disabled: false }));

    fireEvent.press(screen.getByTestId('seller-send'));
    expect(await screen.findByText('Application in review')).toBeTruthy();
    expect(jest.mocked(uploadImage).mock.calls[0]![1]).toBe('SELLER_ID');
    // The name and NIDA number are not sent: the API takes them from Lipa.
    expect(sent('POST', '/api/v1/sellers/applications')[0]!.body).toEqual({
      merchantToken: 'mt-1', shopName: 'Mama Lishe Kitchen', category: 'FOOD', about: 'Pilau and chapati, delivered in Arusha',
      region: 'Arusha', payoutNetwork: 'MPESA', payoutMsisdn: '+255712345678', idMediaId: 'id-media-1', rulesAccepted: true,
    });
    expect(screen.getByLabelText('Step 2 of 3: Kidili reviews')).toBeTruthy();
    expect(screen.getByText('Mama Lishe Kitchen')).toBeTruthy();
  });

  it('asks for the name and NIDA number when Lipa has none, and sends them', async () => {
    api(none, [], { ...LIPA, lipaName: null, legalName: null, nidaLast4: null, payoutNetwork: null, payoutMsisdn: null });
    renderRouter(routes, { initialUrl: '/sell' });
    await signInToLipa();
    expect(screen.getByTestId('seller-shop-name').props.value).toBe('');
    expect(screen.queryByText('These come from your Lipa account. If one is wrong, ask Lipa to fix it first.')).toBeNull();
    // The rules since D-23: buyers pay into the Lipa account, and refunds are the seller's (K6 P3.8).
    expect(screen.getByText(/Buyers pay straight into your Lipa account/)).toBeTruthy();
    expect(screen.getByText(/refund them through Lipa straight away/)).toBeTruthy();
    fillShop();
    fireEvent.changeText(screen.getByTestId('seller-legal-name'), 'Amina Juma Mollel');
    fireEvent.changeText(screen.getByTestId('seller-nida'), '19900101-12345-00001-23');
    await sendApplication();
    expect(sent('POST', '/api/v1/sellers/applications')[0]!.body).toMatchObject({
      merchantToken: 'mt-1', legalName: 'Amina Juma Mollel', nidaNumber: '19900101123450000123',
    });
  });

  it('when the Lipa sign-in has run out, signs in again and keeps what was typed', async () => {
    renderRouter(routes, { initialUrl: '/sell' });
    await signInToLipa();
    fillShop();
    applyFails = 'MERCHANT_CHECK_EXPIRED';
    fireEvent.press(screen.getByTestId('seller-id-library'));
    expect(await screen.findByText('ID photo added')).toBeTruthy();
    fireEvent.press(screen.getByRole('checkbox', { name: /I accept the seller rules/ }));
    await waitFor(() => expect(screen.getByTestId('seller-send').props.accessibilityState).toMatchObject({ disabled: false }));
    fireEvent.press(screen.getByTestId('seller-send'));

    expect(await screen.findByText("It's been a while, so please sign in to Lipa again. Everything you typed is still here.")).toBeTruthy();
    await signInToLipa();
    expect(screen.getByTestId('seller-shop-name').props.value).toBe('Mama Lishe Kitchen');
    expect(screen.getByText('ID photo added')).toBeTruthy();
  });

  it('says when Lipa cannot be reached, and lets you use another Lipa account', async () => {
    renderRouter(routes, { initialUrl: '/sell' });
    expect(await screen.findByText('Your Lipa account')).toBeTruthy();
    fireEvent.changeText(screen.getByTestId('seller-lipa-code'), '99999999');
    fireEvent.changeText(screen.getByTestId('seller-lipa-password'), 'right');
    fireEvent.press(screen.getByTestId('seller-lipa-continue'));
    expect(await screen.findByText("We couldn't reach Lipa just now. Please try again in a little while.")).toBeTruthy();

    await signInToLipa();
    fireEvent.press(screen.getByTestId('seller-lipa-other'));
    expect(await screen.findByText('Your Lipa account')).toBeTruthy();
    expect(screen.getByTestId('seller-lipa-password').props.value).toBe('');
  });

  it('an application in review shows what was sent, not the form', async () => {
    api({ isSeller: false, shop: null, application: application('PENDING') });
    renderRouter(routes, { initialUrl: '/sell' });
    expect(await screen.findByText('Application in review')).toBeTruthy();
    expect(screen.getByText('What you sent')).toBeTruthy();
    expect(screen.queryByTestId('seller-send')).toBeNull();
  });

  it("a rejection shows Kidili's reason; Apply again opens the form with the shop name kept", async () => {
    api({ isSeller: false, shop: null, application: application('REJECTED', { reason: 'The ID photo is blurred.' }) });
    renderRouter(routes, { initialUrl: '/sell' });
    expect(await screen.findByText('Application not approved')).toBeTruthy();
    expect(screen.getByText('The ID photo is blurred.')).toBeTruthy();
    fireEvent.press(screen.getByTestId('seller-apply-again'));
    await signInToLipa();
    // The shop name applied with before is kept, not replaced by Lipa's display name.
    expect(screen.getByTestId('seller-shop-name').props.value).toBe('Mama Lishe Kitchen');
  });
});

describe('My shop (§16.9 step 3)', () => {
  it('an approved seller is sent from Apply to sell to My shop, and saves the delivery fee and pick-up', async () => {
    api({ isSeller: true, shop: shop(), application: application('APPROVED') });
    renderRouter(routes, { initialUrl: '/sell' });
    expect(await screen.findByText('Delivery fee per order (TSh)')).toBeTruthy();
    // Since D-23 buyers pay straight into the shop's Lipa account: no payout number is promised.
    expect(screen.getByText('Straight into your Lipa account')).toBeTruthy();
    expect(screen.queryByText('M-Pesa · +255712345678')).toBeNull();
    expect(screen.getByTestId('shop-save').props.accessibilityState).toMatchObject({ disabled: true });

    fireEvent.changeText(screen.getByTestId('shop-fee'), '5,000');
    expect(screen.getByTestId('shop-fee').props.value).toBe('5000');
    fireEvent(screen.getByTestId('shop-pickup'), 'valueChange', true);
    fireEvent.press(screen.getByTestId('shop-save'));
    await waitFor(() => expect(sent('PATCH', '/api/v1/me/seller')).toHaveLength(1));
    expect(sent('PATCH', '/api/v1/me/seller')[0]!.body).toEqual({ deliveryFeeTzs: 5000, offersPickup: true });
    expect(await screen.findByText('Shop saved')).toBeTruthy();
  });

  it('a suspended shop says so, with the reason', async () => {
    api({ isSeller: true, shop: shop({ suspended: true, suspendedReason: 'Fake goods reported' }), application: application('APPROVED') });
    renderRouter(routes, { initialUrl: '/my-shop' });
    expect(await screen.findByText('Shop suspended')).toBeTruthy();
    expect(screen.getByText('Reason: Fake goods reported')).toBeTruthy();
  });

  it('someone who is not a seller is sent to Apply to sell', async () => {
    renderRouter(routes, { initialUrl: '/my-shop' });
    expect(await screen.findByText('Your Lipa account')).toBeTruthy();
  });

  it("My profile shows a seller's shop card, which opens My shop; the menu has My shop", async () => {
    api({ isSeller: true, shop: shop(), application: application('APPROVED') });
    renderRouter(routes, { initialUrl: '/profile' });
    fireEvent.press(await screen.findByTestId('profile-shop'));
    expect(await screen.findByText('Delivery fee per order (TSh)')).toBeTruthy();
  });

  it('the profile menu offers Start selling to everyone else', async () => {
    renderRouter(routes, { initialUrl: '/profile' });
    fireEvent.press(await screen.findByTestId('profile-menu'));
    const sheet = await screen.findByTestId('sheet');
    expect(await within(sheet).findByText('Start selling')).toBeTruthy();
    expect(screen.queryByTestId('profile-shop')).toBeNull();
  });
});

describe('Seller decisions in Activity (§16.12)', () => {
  const decision = (type: string, id: string) => ({
    id, type, actor: { id: 'u1', username: 'amina', displayName: null, avatarUrl: null, isFollowing: false }, postId: null,
    postThumbUrl: null, commentId: null, commentExcerpt: null, targetAvailable: false, read: true, createdAt: new Date().toISOString(),
  });

  it('reads as being about you, and opens Apply to sell with the reason', async () => {
    api({ isSeller: false, shop: null, application: application('REJECTED', { reason: 'Use your own number.' }) },
      [decision('SELLER_REJECTED', 'n1')]);
    renderRouter(routes, { initialUrl: '/activity' });
    const row = await screen.findByText(/Your seller application wasn't approved\./);
    expect(screen.queryByText('amina')).toBeNull();
    fireEvent.press(row);
    expect(await screen.findByText('Use your own number.')).toBeTruthy();
  });
});

describe('numbers as the API takes them', () => {
  it('reads a Tanzanian mobile number however it is typed', () => {
    for (const typed of ['0712345678', '0712 345 678', '712345678', '255712345678', '+255 712 345 678']) {
      expect(toMsisdn(typed)).toBe('+255712345678');
    }
    expect(toMsisdn('0612345678')).toBe('+255612345678');
    expect(toMsisdn('0812345678')).toBeNull();
    expect(toMsisdn('071234567')).toBeNull();
  });

  it('reads a Lipa code with spaces, and writes a payout number the local way', () => {
    expect(toLipaCode('304 002 27')).toBe('30400227');
    expect(toLipaCode('12')).toBeNull();
    expect(toLipaCode('3040a')).toBeNull();
    expect(localPhone('+255754000111')).toBe('0754 000 111');
  });

  it('reads a NIDA number with or without dashes', () => {
    expect(toNida('19900101-12345-00001-23')).toBe('19900101123450000123');
    expect(toNida('1990010112345000012')).toBeNull();
    expect(toNida('1990010112345000012x')).toBeNull();
  });
});
