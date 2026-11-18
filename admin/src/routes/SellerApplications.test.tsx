// Seller applications in the portal (App Flow §16.11; BR-SH-02/03, NFR-11, Kidili K6a): the list
// with its flags and the sidebar's count, an application with the NIDA number masked, Show ID photo
// (asked for only on a click), Approve and Reject with a reason, and Suspend for an approved seller.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { useSession } from '@/stores/session';
import { renderAt } from '@/test/render';

const admin = { id: 'a1', email: 'moda@jamiiair.test', displayName: 'Moda', role: 'MODERATOR' as const };

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

const item = {
  applicationId: 'sa1', status: 'PENDING', shopName: 'Mama Lishe Kitchen', category: 'FOOD', region: 'Arusha',
  createdAt: daysAgo(1), reviewedAt: null, userId: 'u1', username: 'amina', displayName: 'Amina', avatarUrl: null,
  userStatus: 'ACTIVE', accountCreatedAt: daysAgo(3), reportsAgainst: 2, suspended: false,
};

const detail = (extra: object = {}) => ({
  ...item, about: 'Pilau and chapati', payoutNetwork: 'MPESA', payoutMsisdn: '+255712345678', legalName: 'Amina Juma Mollel',
  nidaLast4: '0123', hasIdPhoto: true, lipaCode: '30400227', lipaName: 'TJ NAFAKA', lipaTin: '151017291',
  lipaVerifiedAt: daysAgo(1), reviewedByName: null, reason: null, postCount: 12, followerCount: 40,
  sellerSuspendedAt: null, sellerSuspendedReason: null,
  earlier: [{ applicationId: 'sa0', status: 'REJECTED', shopName: 'Amina Foods', reason: 'Blurred ID photo', createdAt: daysAgo(20) }],
  ...extra,
});

let calls: { method: string; path: string; query: string; body: unknown }[] = [];
let current = detail();

function api() {
  calls = [];
  global.fetch = vi.fn(async (input: Request | string) => {
    const request = typeof input === 'string' ? new Request(input) : input;
    const { pathname, search } = new URL(request.url, 'http://portal.test');
    const body: unknown = request.method === 'POST' ? await request.clone().json().catch(() => null) : null;
    calls.push({ method: request.method, path: pathname, query: search, body });
    if (pathname === '/api/v1/admin/auth/refresh') {
      return json(200, { accessToken: 'token-1', expiresIn: 900, admin: useSession.getState().admin });
    }
    if (pathname === '/api/v1/admin/seller-applications') {
      const status = new URLSearchParams(search).get('status');
      return json(200, { items: status === 'PENDING' ? [item] : [], nextCursor: null });
    }
    if (pathname === '/api/v1/admin/seller-applications/sa1') return json(200, current);
    if (pathname === '/api/v1/admin/seller-applications/sa1/id-photo') return json(200, { url: 'http://media.test/id.webp?sig=1' });
    if (pathname === '/api/v1/admin/seller-applications/sa1/approve') {
      return json(200, { applicationId: 'sa1', status: 'APPROVED', userId: 'u1', notificationId: 'n1' });
    }
    if (pathname === '/api/v1/admin/seller-applications/sa1/reject') {
      return json(200, { applicationId: 'sa1', status: 'REJECTED', userId: 'u1', notificationId: 'n1' });
    }
    if (pathname === '/api/v1/admin/sellers/u1/suspend') return json(200, { userId: 'u1', suspended: true });
    return json(200, {});
  }) as unknown as typeof fetch;
}

beforeEach(() => {
  useSession.setState({ status: 'signedIn', accessToken: 'token-1', admin, startedAt: Date.now(), notice: null });
  current = detail();
  api();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Seller applications (App Flow §16.11)', () => {
  it('lists pending applications with a new account and several reports flagged, and counts them in the sidebar', async () => {
    const user = userEvent.setup();
    renderAt(<App />, '/seller-applications');
    const shop = await screen.findByRole('link', { name: 'Mama Lishe Kitchen' });
    expect(shop.getAttribute('href')).toBe('/seller-applications/sa1');
    expect(screen.getByText('(new account)')).toBeTruthy();
    expect(screen.getByText('2').className).toContain('text-destructive');
    const nav = screen.getByRole('navigation', { name: 'Sections' });
    await waitFor(() => expect(within(nav).getByRole('link', { name: /Seller applications/ }).textContent).toContain('1'));

    await user.click(screen.getByRole('button', { name: 'Rejected' }));
    expect(await screen.findByText('No application has been rejected.')).toBeTruthy();
    expect(calls.some((c) => c.path === '/api/v1/admin/seller-applications' && c.query.includes('status=REJECTED'))).toBe(true);
  });

  it('an application: the Lipa account, the NIDA number masked, the ID photo only after Show ID photo, earlier applications', async () => {
    const user = userEvent.setup();
    renderAt(<App />, '/seller-applications/sa1');
    expect(await screen.findByText('Amina Juma Mollel')).toBeTruthy();
    expect(screen.getByText('30400227')).toBeTruthy();
    expect(screen.getByText('TJ NAFAKA')).toBeTruthy();
    expect(screen.getByText('151017291')).toBeTruthy();
    expect(screen.getByText('•••• •••• •••• •••• 0123')).toBeTruthy();
    expect(screen.getByText('M-Pesa ·', { exact: false })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Amina Foods' })).toBeTruthy();
    expect(screen.queryByAltText('The applicant’s ID')).toBeNull();
    expect(calls.some((c) => c.path.endsWith('/id-photo'))).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Show ID photo' }));
    expect((await screen.findByAltText('The applicant’s ID')).getAttribute('src')).toBe('http://media.test/id.webp?sig=1');
    expect(calls.filter((c) => c.path.endsWith('/id-photo'))).toHaveLength(1);
  });

  it('Approve and Reject send the note; the rejection says the applicant reads it', async () => {
    const user = userEvent.setup();
    renderAt(<App />, '/seller-applications/sa1');
    await user.click(await screen.findByRole('button', { name: 'Approve seller' }));
    let dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Reason'), 'ID and payout name match');
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/sa1/approve'))?.body).toEqual({ note: 'ID and payout name match' }));

    await user.click(await screen.findByRole('button', { name: 'Reject' }));
    dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/The applicant reads your note as the reason/)).toBeTruthy();
    await user.type(within(dialog).getByLabelText('Reason'), 'The payout number is not in your name.');
    await user.click(within(dialog).getByRole('button', { name: 'Reject' }));
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/sa1/reject'))?.body).toEqual({ note: 'The payout number is not in your name.' }));
  });

  it('an approved seller can be suspended from selling', async () => {
    current = detail({ status: 'APPROVED', reviewedAt: daysAgo(1), reviewedByName: 'Moda' });
    const user = userEvent.setup();
    renderAt(<App />, '/seller-applications/sa1');
    expect(screen.queryByRole('button', { name: 'Approve seller' })).toBeNull();
    await user.click(await screen.findByRole('button', { name: 'Suspend from selling' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Reason'), 'Fake goods reported');
    await user.click(within(dialog).getByRole('button', { name: 'Suspend' }));
    await waitFor(() => expect(calls.find((c) => c.path === '/api/v1/admin/sellers/u1/suspend')?.body).toEqual({ note: 'Fake goods reported' }));
  });

  it('an application sent before the Lipa sign-in says so', async () => {
    current = detail({ lipaCode: null, lipaName: null, lipaTin: null, lipaVerifiedAt: null });
    renderAt(<App />, '/seller-applications/sa1');
    expect(await screen.findByText('Sent before Apply to sell asked for a Lipa account.')).toBeTruthy();
  });
});
