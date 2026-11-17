// Products in the portal (App Flow §16.11; BR-SH-15, Kidili K6b): the list with its shop and open
// reports, a product's page (photos behind the blur, stock, Hide from Shops with a reason), and a
// reported product on the report page with Hide product that closes the report.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { useSession } from '@/stores/session';
import { renderAt } from '@/test/render';

const admin = { id: 'a1', email: 'moda@jamiiair.test', displayName: 'Moda', role: 'MODERATOR' as const };

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const item = {
  productId: 'pr1', name: 'Kitenge dress', category: 'FASHION', priceTzs: 45000, status: 'ACTIVE', hiddenAt: null,
  cover: { thumbUrl: 'http://media.test/thumb.webp', feedUrl: 'http://media.test/feed.webp', blurhash: null },
  sellerId: 'u9', sellerUsername: 'neema', shopName: 'Neema Fashions', sellerSuspended: false, openReports: 1,
  createdAt: '2026-11-17T08:00:00Z',
};

const detail = {
  productId: 'pr1', name: 'Kitenge dress', category: 'FASHION', description: 'Cotton, made in Arusha', priceTzs: 45000,
  pickupAllowed: true, status: 'ACTIVE', hiddenAt: null, hiddenReason: null, createdAt: '2026-11-17T08:00:00Z',
  updatedAt: '2026-11-17T08:00:00Z', deletedAt: null,
  media: [{ id: 'm1', status: 'READY', blurhash: null, feedUrl: 'http://media.test/feed.webp', thumbUrl: 'http://media.test/thumb.webp' }],
  options: [{ id: 'o1', label: 'S', stock: 2 }, { id: 'o2', label: 'M', stock: 0 }],
  sellerId: 'u9', sellerUsername: 'neema', sellerDisplayName: 'Neema', sellerAvatarUrl: null, sellerStatus: 'ACTIVE',
  shopName: 'Neema Fashions', shopRegion: 'Arusha', deliveryFeeTzs: 3000, sellerSuspendedAt: null, sellerSuspendedReason: null,
  reports: [{ reportId: 'rep9', status: 'OPEN', reason: 'FALSE_INFORMATION', reporterUsername: 'amina', createdAt: '2026-11-18T08:00:00Z' }],
  history: [],
};

let calls: { method: string; path: string; search: string; body: unknown }[] = [];

function api() {
  calls = [];
  global.fetch = vi.fn(async (input: Request | string) => {
    const request = typeof input === 'string' ? new Request(input) : input;
    const { pathname, search } = new URL(request.url, 'http://portal.test');
    const body: unknown = request.method === 'POST' ? await request.clone().json().catch(() => null) : null;
    calls.push({ method: request.method, path: pathname, search, body });
    if (pathname === '/api/v1/admin/auth/refresh') {
      return json(200, { accessToken: 'token-1', expiresIn: 900, admin: useSession.getState().admin });
    }
    if (pathname === '/api/v1/admin/products') return json(200, { items: [item], nextCursor: null });
    if (pathname === '/api/v1/admin/products/pr1') return json(200, detail);
    if (pathname === '/api/v1/admin/products/pr1/hide') return json(200, { productId: 'pr1', hidden: true });
    if (pathname === '/api/v1/admin/reports/rep9' && request.method === 'GET') {
      return json(200, {
        reportId: 'rep9', status: 'REVIEWING', targetType: 'PRODUCT', reason: 'FALSE_INFORMATION', details: 'Not real kitenge',
        createdAt: '2026-11-18T08:00:00Z', resolvedAt: null, resolvedByName: null, reporterId: 'u1', reporterUsername: 'amina',
        reportedUserId: 'u9', reportedUsername: 'neema', reportedDisplayName: 'Neema', reportedUserStatus: 'ACTIVE', reportedAvatarUrl: null,
        target: { productId: 'pr1', name: 'Kitenge dress', category: 'FASHION', description: 'Cotton, made in Arusha', priceTzs: 45000,
          status: 'ACTIVE', createdAt: '2026-11-17T08:00:00Z', hiddenAt: null, hiddenReason: null, deletedAt: null,
          shopName: 'Neema Fashions', media: detail.media, options: detail.options },
        otherReports: [], userHistory: [],
      });
    }
    return json(200, {});
  }) as unknown as typeof fetch;
}

beforeEach(() => {
  useSession.setState({ status: 'signedIn', accessToken: 'token-1', admin, startedAt: Date.now(), notice: null });
  api();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Products (App Flow §16.11)', () => {
  it('lists products with their shop, price and open reports, filters, and is in the sidebar', async () => {
    const user = userEvent.setup();
    renderAt(<App />, '/products');
    const link = await screen.findByRole('link', { name: 'Kitenge dress' });
    expect(link.getAttribute('href')).toBe('/products/pr1');
    expect(screen.getByText('TSh 45,000')).toBeTruthy();
    expect(screen.getByRole('link', { name: '@neema' })).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Products' }).length).toBeGreaterThan(0);

    await user.selectOptions(screen.getByLabelText('Show'), 'REPORTED');
    await waitFor(() => expect(calls.some((c) => c.path === '/api/v1/admin/products' && c.search.includes('filter=REPORTED'))).toBe(true));
  });

  it('a product’s page: photos behind the blur, stock, the report, and Hide from Shops with a reason', async () => {
    const user = userEvent.setup();
    renderAt(<App />, '/products/pr1');
    expect(await screen.findByText('Cotton, made in Arusha')).toBeTruthy();
    expect(screen.getByText('M: 0')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Click to show/ })).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Reported for false information' }).getAttribute('href')).toBe('/reports/rep9');

    await user.click(screen.getByRole('button', { name: 'Hide from Shops' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/with your note as the reason/)).toBeTruthy();
    await user.type(within(dialog).getByLabelText('Reason'), 'Counterfeit brand');
    await user.click(within(dialog).getByRole('button', { name: 'Hide' }));
    await waitFor(() => expect(calls.find((c) => c.path === '/api/v1/admin/products/pr1/hide')?.body).toEqual({ note: 'Counterfeit brand' }));
  });

  it('a reported product: its photos, price and shop, and Hide product that closes the report', async () => {
    const user = userEvent.setup();
    renderAt(<App />, '/reports/rep9');
    expect(await screen.findByLabelText('The reported product')).toBeTruthy();
    expect(screen.getByText('TSh 45,000 · sold by Neema Fashions')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open the product' }).getAttribute('href')).toBe('/products/pr1');
    await user.click(screen.getByRole('button', { name: 'Hide product' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Reason'), 'Counterfeit brand');
    await user.click(within(dialog).getByRole('button', { name: 'Hide' }));
    await waitFor(() => expect(calls.find((c) => c.path === '/api/v1/admin/products/pr1/hide')?.body)
      .toMatchObject({ note: 'Counterfeit brand', reportId: 'rep9' }));
  });
});
