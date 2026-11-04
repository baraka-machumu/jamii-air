// Udaku rooms in the portal (App Flow §16.11; BR-UD-09/11, Kidili K4.5): the list with its open
// reports, a room's page (posts behind the blur, Hide post, Close room, Verify), and a reported
// room post on the report page.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { useSession } from '@/stores/session';
import { renderAt } from '@/test/render';

const admin = { id: 'a1', email: 'moda@jamiiair.test', displayName: 'Moda', role: 'MODERATOR' as const };

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const roomItem = {
  roomId: 'r1', name: 'Dar Gossip', topic: 'ENTERTAINMENT', avatarUrl: null, isListed: true, isVerified: false,
  memberCount: 1200, postCount: 40, closedAt: null, deletedAt: null, createdAt: '2026-11-01T08:00:00Z',
  hostId: 'u1', hostUsername: 'juma', openReports: 2,
};

const roomPost = {
  roomPostId: 'rp1', kind: 'PHOTO', body: 'uvumi mbaya', status: 'PUBLISHED', reactionCount: 5, viewCount: 90,
  createdAt: '2026-11-02T08:00:00Z', hiddenAt: null, hiddenReason: null, deletedAt: null, poll: null,
  media: [{ kind: 'IMAGE', feedUrl: 'http://media.test/feed.webp', thumbUrl: 'http://media.test/thumb.webp', posterUrl: null, videoUrl: null }],
};

const roomDetail = {
  ...roomItem, about: 'Habari za mjini', avatarUrl: null, closedReason: null,
  hostDisplayName: 'Juma', hostStatus: 'ACTIVE', hostIsVerified: false,
  posts: [roomPost],
  openReports: [{ reportId: 'rep1', targetType: 'ROOM_POST', reason: 'FALSE_INFORMATION', roomPostId: 'rp1', reporterUsername: 'neema', createdAt: '2026-11-03T08:00:00Z' }],
  moderationHistory: [],
};

let calls: { method: string; path: string; body: unknown }[] = [];

function api() {
  calls = [];
  global.fetch = vi.fn(async (input: Request | string) => {
    const request = typeof input === 'string' ? new Request(input) : input;
    const { pathname } = new URL(request.url, 'http://portal.test');
    const body: unknown = request.method === 'POST' ? await request.clone().json().catch(() => null) : null;
    calls.push({ method: request.method, path: pathname, body });
    if (pathname === '/api/v1/admin/auth/refresh') {
      return json(200, { accessToken: 'token-1', expiresIn: 900, admin: useSession.getState().admin });
    }
    if (pathname === '/api/v1/admin/rooms') return json(200, { items: [roomItem], nextCursor: null });
    if (pathname === '/api/v1/admin/rooms/r1') return json(200, roomDetail);
    if (pathname === '/api/v1/admin/room-posts/rp1/hide') return json(200, { roomPostId: 'rp1', status: 'HIDDEN' });
    if (pathname === '/api/v1/admin/rooms/r1/close') return json(200, { roomId: 'r1', closed: true });
    if (pathname === '/api/v1/admin/rooms/r1/verify') return json(200, { roomId: 'r1', isVerified: true });
    if (pathname === '/api/v1/admin/reports/rep1' && request.method === 'GET') {
      return json(200, {
        reportId: 'rep1', status: 'REVIEWING', targetType: 'ROOM_POST', reason: 'FALSE_INFORMATION', details: null,
        createdAt: '2026-11-03T08:00:00Z', resolvedAt: null, resolvedByName: null, reporterId: 'u2', reporterUsername: 'neema',
        reportedUserId: 'u1', reportedUsername: 'juma', reportedDisplayName: 'Juma', reportedUserStatus: 'ACTIVE', reportedAvatarUrl: null,
        target: { roomPostId: 'rp1', roomId: 'r1', roomName: 'Dar Gossip', kind: 'TEXT', body: 'uvumi mbaya', status: 'PUBLISHED',
          createdAt: '2026-11-02T08:00:00Z', hiddenAt: null, hiddenReason: null, deletedAt: null, media: [], poll: null },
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

describe('Udaku rooms (App Flow §16.11)', () => {
  it('lists rooms with their host and open reports, and is in the sidebar', async () => {
    renderAt(<App />, '/rooms');
    const link = await screen.findByRole('link', { name: 'Dar Gossip' });
    expect(link.getAttribute('href')).toBe('/rooms/r1');
    expect(screen.getByRole('link', { name: '@juma' })).toBeTruthy();
    expect(screen.getAllByRole('link', { name: 'Udaku rooms' }).length).toBeGreaterThan(0);
  });

  it('a room’s page: the post behind the blur, Hide post with a reason, Close room and Verify', async () => {
    const user = userEvent.setup();
    renderAt(<App />, '/rooms/r1');
    expect(await screen.findByText('uvumi mbaya')).toBeTruthy();
    expect(screen.getByText('Reported')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Click to show/ })).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Hide post' }));
    let dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Reason'), 'False rumour');
    await user.click(within(dialog).getByRole('button', { name: 'Hide' }));
    await waitFor(() => expect(calls.find((c) => c.path === '/api/v1/admin/room-posts/rp1/hide')?.body).toEqual({ note: 'False rumour' }));

    await user.click(await screen.findByRole('button', { name: 'Close the room' }));
    dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/the host also sees your note as the reason/)).toBeTruthy();
    await user.type(within(dialog).getByLabelText('Reason'), 'Spreading rumours');
    await user.click(within(dialog).getByRole('button', { name: 'Close room' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/api/v1/admin/rooms/r1/close')).toBe(true));

    await user.click(await screen.findByRole('button', { name: 'Verify the room' }));
    dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Reason'), 'Official fan club');
    await user.click(within(dialog).getByRole('button', { name: 'Verify' }));
    await waitFor(() => expect(calls.find((c) => c.path === '/api/v1/admin/rooms/r1/verify')?.body).toEqual({ note: 'Official fan club' }));
  });

  it('a reported room post: its text, its room, and Hide room post that closes the report', async () => {
    const user = userEvent.setup();
    renderAt(<App />, '/reports/rep1');
    expect(await screen.findByLabelText('The reported room post')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open the room' }).getAttribute('href')).toBe('/rooms/r1');
    await user.click(screen.getByRole('button', { name: 'Hide room post' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Reason'), 'False rumour');
    await user.click(within(dialog).getByRole('button', { name: 'Hide' }));
    await waitFor(() => expect(calls.find((c) => c.path === '/api/v1/admin/room-posts/rp1/hide')?.body)
      .toMatchObject({ note: 'False rumour', reportId: 'rep1' }));
  });
});
