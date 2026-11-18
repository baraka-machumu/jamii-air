// Kidili K6b against a stubbed API: the catalogue (App Flow §16.8–§16.10; BR-SH-01, 04, 05, 15).
// Home · Shops with its categories and search, a product page (options, the shop with Message,
// delivery, Report), New product from the Create menu (photos uploaded as PRODUCT, options, the
// exact request with its Idempotency-Key), My shop's products with their states, the seller's own
// product (Kidili's reason, Pause), and a seller's shop card on their profile.
import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { toPrice } from '@/api/shops';
import { tokenStore } from '@/auth/tokenStore';
import { closeSheet } from '@/components/Sheet';
import { hideToast } from '@/components/Toast';
import { uploadImage } from '@/media/upload';
import { useHomeSection } from '@/stores/home';
import { useSession } from '@/stores/session';
import { useSettings } from '@/stores/settings';
import { emptyPage, json, me, type StubRequest, stubApi } from '@/test/api';
import { routes } from '@/test/routes';

jest.mock('@expo-google-fonts/nunito', () => ({ useFonts: () => [true], Nunito_800ExtraBold: 1 }));
jest.mock('@/auth/tokenStore', () => jest.requireActual('@/test/memoryTokenStore'));
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: jest.fn(async () => ({
    canceled: false,
    assets: [{ uri: 'file:///a.jpg', width: 3000, height: 3000 }, { uri: 'file:///b.jpg', width: 3000, height: 2000 }],
  })),
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchCameraAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
}));
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: () => {
      const context = {
        resize: () => context,
        crop: () => context,
        renderAsync: async () => ({ width: 2048, height: 2048, saveAsync: async () => ({ uri: 'file:///small.jpg', width: 2048, height: 2048 }) }),
      };
      return context;
    },
  },
}));
jest.mock('@/media/upload', () => {
  let n = 0;
  return { ...jest.requireActual('@/media/upload'), uploadImage: jest.fn(async () => `photo-${++n}`) };
});

const cover = { url: 'http://img/feed.webp', thumbUrl: 'http://img/thumb.webp', blurhash: null, width: 1080, height: 1080 };
const card = (id: string, extra: object = {}) => ({
  id, name: `Kitenge dress ${id}`, category: 'FASHION', priceTzs: 45000, cover, inStock: true, sellerId: 'u9',
  sellerUsername: 'neema', shopName: 'Neema Fashions', createdAt: '2026-11-18T08:00:00.000Z', ...extra,
});
const seller = { id: 'u9', username: 'neema', displayName: 'Neema', avatarUrl: null, isVerified: false, shopName: 'Neema Fashions', region: 'Arusha', deliveryFeeTzs: 3000 };
const product = (extra: object = {}) => ({
  id: 'pr1', name: 'Kitenge dress', category: 'FASHION', description: 'Cotton, made in Arusha', priceTzs: 45000,
  pickupAllowed: true, pickupAvailable: true, status: 'ACTIVE', hiddenReason: null, isMine: false, shopSuspended: false,
  photos: [{ id: 'm1', status: 'READY', blurhash: null, url: 'http://img/1.webp', thumbUrl: null, width: 1080, height: 1080 }],
  options: [{ id: 'o1', label: 'S', stock: 2 }, { id: 'o2', label: 'M', stock: 0 }],
  seller, createdAt: '2026-11-18T08:00:00.000Z', updatedAt: '2026-11-18T08:00:00.000Z', ...extra,
});
const myShop = {
  shopName: 'Neema Fashions', category: 'FASHION', region: 'Arusha', payoutNetwork: 'MPESA', payoutMsisdn: '+255712345678',
  deliveryFeeTzs: 3000, offersPickup: true, approvedAt: '2026-11-04T08:00:00.000Z', suspended: false, suspendedReason: null,
};
const approved = { isSeller: true, shop: myShop, application: null };
const notSeller = { isSeller: false, shop: null, application: null };

let requests: StubRequest[];
const sent = (method: string, path: string) => requests.filter((r) => r.method === method && r.path === path);

function api({ cards = [card('pr1'), card('pr2', { inStock: false })], theProduct = product(), seller: mine = notSeller as object,
  myProducts = [] as object[], shop = null as object | null } = {}) {
  requests = stubApi((req) => {
    if (req.path === '/api/v1/me') return json(200, me);
    if (req.path === '/api/v1/me/seller') return json(200, mine);
    if (req.path === '/api/v1/shops/products') return json(200, { items: cards, nextCursor: null });
    if (req.path === '/api/v1/me/products') return json(200, { items: myProducts, nextCursor: null });
    if (req.path === '/api/v1/products' && req.method === 'POST') return json(201, product({ id: 'new1', isMine: true, name: req.body.name }));
    if (req.path === '/api/v1/products/pr1/pause') return json(200, { id: 'pr1', status: 'PAUSED' });
    if (req.path.startsWith('/api/v1/products/')) return json(200, theProduct);
    if (req.path === '/api/v1/shops/u9') return shop ? json(200, shop) : json(404, { error: { code: 'SHOP_NOT_FOUND', message: '' } });
    if (req.path === '/api/v1/users/neema') {
      return json(200, { id: 'u9', username: 'neema', displayName: 'Neema', avatarUrl: null, bio: null, avatarLargeUrl: null, postCount: 0,
        followerCount: 1, followingCount: 1, isMe: false, isFollowing: false, followsMe: false, isBlockedByMe: false, isPrivate: false,
        canSeeContent: true, followRequested: false, followRequestCount: 0, isVerified: false, shareUrl: 'https://jamii.test/u/neema', createdAt: '' });
    }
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
  useHomeSection.setState({ section: 'posts' });
  hideToast();
  closeSheet();
});

describe('Home · Shops (§16.8 step 1)', () => {
  it('lists products on sale, filters by category, and opens a product', async () => {
    renderRouter(routes, { initialUrl: '/' });
    fireEvent.press(await screen.findByTestId('home-shops'));
    expect(await screen.findByLabelText('Kitenge dress pr1, TSh 45,000, Neema Fashions')).toBeTruthy();
    expect(screen.getByLabelText('Kitenge dress pr2, TSh 45,000, Neema Fashions, Out of stock')).toBeTruthy();

    fireEvent.press(screen.getByTestId('shops-category-FASHION'));
    await waitFor(() => expect(requests.some((r) => r.path === '/api/v1/shops/products' && r.url.includes('category=FASHION'))).toBe(true));

    fireEvent.press(await screen.findByTestId('product-pr1'));
    expect(await screen.findByText('Cotton, made in Arusha')).toBeTruthy();
    expect(screen.getByText('TSh 45,000')).toBeTruthy();
    expect(screen.getByText('2 left')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'M, Out of stock' }).props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByText('Delivery TSh 3,000 per order')).toBeTruthy();
    expect(screen.getByText('You can pick it up')).toBeTruthy();

    fireEvent.press(screen.getByTestId('product-menu'));
    expect(await within(await screen.findByTestId('sheet')).findByText('Report product')).toBeTruthy();
  });

  it('says so when nothing is on sale', async () => {
    api({ cards: [] });
    useHomeSection.setState({ section: 'shops' });
    renderRouter(routes, { initialUrl: '/' });
    expect(await screen.findByText('Nothing on sale yet')).toBeTruthy();
  });
});

describe('New product (§16.9 step 2)', () => {
  it('+ → Sell a product opens New product for a seller; List product uploads the photos and sends the product', async () => {
    api({ seller: approved });
    renderRouter(routes, { initialUrl: '/' });
    await screen.findByText("It's quiet here, for now");
    fireEvent.press(screen.getByTestId('tab-create'));
    fireEvent.press(await screen.findByTestId('create-sell'));
    expect((await screen.findByTestId('product-submit')).props.accessibilityState).toMatchObject({ disabled: true });

    fireEvent.press(screen.getByTestId('product-library'));
    expect(await screen.findByLabelText('Cover photo')).toBeTruthy();
    fireEvent.changeText(screen.getByTestId('product-name'), ' Kitenge dress ');
    fireEvent.press(screen.getByTestId('product-category-FASHION'));
    fireEvent.changeText(screen.getByTestId('product-price'), '45,000');
    expect(screen.getByTestId('product-price').props.value).toBe('45000');
    fireEvent(screen.getByTestId('product-has-options'), 'valueChange', true);
    fireEvent.changeText(screen.getByTestId('product-option-0'), 'Red');
    fireEvent.changeText(screen.getByTestId('product-option-1'), 'red');
    fireEvent(screen.getByTestId('product-option-1'), 'blur');
    expect(screen.getByText('Two options have the same name.')).toBeTruthy();
    fireEvent.changeText(screen.getByTestId('product-option-1'), 'Blue');
    fireEvent.changeText(screen.getByTestId('product-option-stock-1'), '4');
    fireEvent(screen.getByTestId('product-pickup'), 'valueChange', false);
    await waitFor(() => expect(screen.getByTestId('product-submit').props.accessibilityState).toMatchObject({ disabled: false }));

    fireEvent.press(screen.getByTestId('product-submit'));
    await waitFor(() => expect(sent('POST', '/api/v1/products')).toHaveLength(1));
    expect(jest.mocked(uploadImage).mock.calls.map((c) => c[1])).toEqual(['PRODUCT', 'PRODUCT']);
    const [create] = sent('POST', '/api/v1/products');
    expect(create!.body).toEqual({
      name: 'Kitenge dress', category: 'FASHION', description: null, priceTzs: 45000, pickupAllowed: false,
      mediaIds: ['photo-1', 'photo-2'], options: [{ label: 'Red', stock: 1 }, { label: 'Blue', stock: 4 }],
    });
    expect(create!.headers['idempotency-key']).toMatch(/^product-/);
    expect(await screen.findByText('Your product is listed')).toBeTruthy();
  });

  it('someone who is not a seller is sent to Apply to sell', async () => {
    renderRouter(routes, { initialUrl: '/product/edit' });
    expect(await screen.findByText('Your Lipa account')).toBeTruthy();
  });

  it('reads a price however it is typed', () => {
    expect(toPrice('45,000')).toBe(45000);
    expect(toPrice('1 500')).toBe(1500);
    expect(toPrice('50')).toBeNull();
    expect(toPrice('abc')).toBeNull();
  });
});

describe('My shop and your own products (§16.9 step 3)', () => {
  it('lists your products with their state; a hidden one shows Kidili\'s reason; Pause takes one off sale', async () => {
    api({
      seller: approved,
      myProducts: [
        { id: 'pr1', name: 'Kitenge dress', category: 'FASHION', priceTzs: 45000, status: 'ACTIVE', hiddenReason: null, cover,
          photosProcessing: 0, stockTotal: 2, optionCount: 2, createdAt: '2026-11-18T08:00:00.000Z' },
        { id: 'pr3', name: 'Kanga set', category: 'FASHION', priceTzs: 20000, status: 'ACTIVE', hiddenReason: 'Fake brand', cover,
          photosProcessing: 0, stockTotal: 5, optionCount: 0, createdAt: '2026-11-17T08:00:00.000Z' },
      ],
      theProduct: product({ isMine: true, hiddenReason: null }),
    });
    renderRouter(routes, { initialUrl: '/my-shop' });
    expect(await screen.findByLabelText('Kitenge dress, TSh 45,000, On sale · 2 in stock')).toBeTruthy();
    expect(screen.getByLabelText('Kanga set, TSh 20,000, Hidden by Kidili')).toBeTruthy();

    fireEvent.press(screen.getByTestId('my-product-pr1'));
    fireEvent.press(await screen.findByTestId('product-pause'));
    await waitFor(() => expect(sent('POST', '/api/v1/products/pr1/pause')).toHaveLength(1));
    expect(await screen.findByText("Paused: it's off sale for now")).toBeTruthy();
  });

  it('the seller sees why Kidili hid a product', async () => {
    api({ seller: approved, theProduct: product({ isMine: true, hiddenReason: 'Fake brand' }) });
    renderRouter(routes, { initialUrl: '/product/pr1' });
    expect(await screen.findByText("Buyers can't see it. Reason: Fake brand")).toBeTruthy();
    expect(screen.queryByTestId('product-ask')).toBeNull();
  });
});

describe("A seller's shop on their profile (§16.10)", () => {
  it('shows the shop card, which opens the shop with its products', async () => {
    api({ shop: { sellerId: 'u9', username: 'neema', displayName: 'Neema', avatarUrl: null, isVerified: false, shopName: 'Neema Fashions',
      category: 'FASHION', region: 'Arusha', deliveryFeeTzs: 0, offersPickup: true, productsOnSale: 2, isMine: false, suspended: false } });
    renderRouter(routes, { initialUrl: '/u/neema' });
    fireEvent.press(await screen.findByTestId('profile-shop-card'));
    expect(await screen.findByText('Free delivery · You can pick it up')).toBeTruthy();
    expect(await screen.findByTestId('product-pr1')).toBeTruthy();
    await waitFor(() => expect(requests.some((r) => r.path === '/api/v1/shops/products' && r.url.includes('sellerId=u9'))).toBe(true));
  });

  it('a profile without a shop has no card', async () => {
    renderRouter(routes, { initialUrl: '/u/neema' });
    await screen.findByText('neema');
    await waitFor(() => expect(sent('GET', '/api/v1/shops/u9')).toHaveLength(1));
    expect(screen.queryByTestId('profile-shop-card')).toBeNull();
  });
});
