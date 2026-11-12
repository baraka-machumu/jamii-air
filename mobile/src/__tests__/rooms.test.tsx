// Kidili K4.4 against a stubbed API: Udaku rooms (App Flow §16.6; BR-UD-01…11). The Udaku tab
// (Rooms to join, Your rooms, the dot), a room as a visitor, a member and its host (join, react,
// vote, read, mute, the composer, a poll), Start a room, members and bans, a closed room, and the
// verified mark.
import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { Alert } from 'react-native';
import { tokenStore } from '@/auth/tokenStore';
import { closeSheet } from '@/components/Sheet';
import { hideToast } from '@/components/Toast';
import { useSession } from '@/stores/session';
import { useSettings } from '@/stores/settings';
import { emptyPage, json, me, type StubRequest, stubApi } from '@/test/api';
import { routes } from '@/test/routes';
import { pressSheet, sheetOptions } from '@/test/sheet';

jest.mock('@expo-google-fonts/nunito', () => ({ useFonts: () => [true], Nunito_800ExtraBold: 1 }));
jest.mock('@/auth/tokenStore', () => jest.requireActual('@/test/memoryTokenStore'));

const host = { id: 'h1', username: 'juma', displayName: 'Juma', avatarUrl: null, isVerified: false };

const room = (extra: object = {}) => ({
  id: 'r1', name: 'Dar Gossip', about: 'Habari za mjini', topic: 'ENTERTAINMENT', avatarUrl: null, avatarLargeUrl: null,
  isListed: true, isVerified: false, memberCount: 12, postCount: 2, closed: false, closedReason: null, host,
  isHost: false, isMember: true, muted: false, unreadCount: 0, shareUrl: 'https://kidili.test/r/r1', createdAt: '2026-11-01T08:00:00.000Z',
  ...extra,
});

const post = (id: string, extra: object = {}) => ({
  id, kind: 'TEXT', body: `Habari ${id}`, status: 'PUBLISHED', media: [], poll: null, reactionCount: 0, reactionCounts: {},
  myReaction: null, viewCount: 3, hiddenReason: null, createdAt: new Date().toISOString(), ...extra,
});

const poll = post('p-poll', {
  kind: 'POLL', body: 'Nani atashinda?',
  poll: { myOptionId: null, voteCount: null, options: [{ id: 'o1', label: 'Simba', voteCount: null }, { id: 'o2', label: 'Yanga', voteCount: null }] },
});

let requests: StubRequest[];
const sent = (method: string, path: string) => requests.filter((r) => r.method === method && r.path === path);

function api({ theRoom = room(), posts = [post('p1', { reactionCount: 2, reactionCounts: { LOVE: 2 } })], mine = [] as object[], cards = [] as object[], counts = 0 } = {}) {
  requests = stubApi((req) => {
    if (req.path === '/api/v1/me') return json(200, me);
    if (req.path === '/api/v1/rooms/mine') return json(200, { items: mine, nextCursor: null });
    if (req.path === '/api/v1/rooms/discover') return json(200, { items: cards, nextCursor: null });
    if (req.path === '/api/v1/rooms/counts') return json(200, { unreadRooms: counts });
    if (req.path === '/api/v1/rooms' && req.method === 'POST') return json(201, room({ id: 'r-new', name: req.body.name, isHost: true, memberCount: 1 }));
    if (req.path === '/api/v1/rooms/r1' && req.method === 'GET') return json(200, theRoom);
    if (req.path === '/api/v1/rooms/r-new') return json(200, room({ id: 'r-new', isHost: true }));
    if (req.path === '/api/v1/rooms/r1/posts' && req.method === 'GET') return json(200, { items: posts, nextCursor: null });
    if (req.path === '/api/v1/rooms/r1/posts' && req.method === 'POST') return json(201, { id: 'p-new', status: 'PUBLISHED' });
    if (req.path === '/api/v1/rooms/r1/read') return json(200, { readUpTo: 'p1', unreadCount: 0 });
    if (req.path === '/api/v1/rooms/r1/join') return json(200, { joined: req.method === 'PUT', memberCount: req.method === 'PUT' ? 13 : 11 });
    if (req.path === '/api/v1/rooms/r1/mute') return json(200, { muted: req.method === 'PUT' });
    if (req.path === '/api/v1/rooms/r1/members') {
      return json(200, { items: [{ user: { id: 'm1', username: 'neema', displayName: null, avatarUrl: null, isVerified: false }, isHost: false, since: '2026-11-02T08:00:00.000Z' }], nextCursor: null });
    }
    if (req.path.startsWith('/api/v1/rooms/r1/members/')) return json(200, { userId: 'm1', isMember: false, banned: true });
    if (req.path.endsWith('/reaction')) {
      const reaction = req.method === 'PUT' ? req.body.reaction as string : null;
      return json(200, { myReaction: reaction, reactionCount: reaction ? 3 : 2, reactionCounts: reaction ? { LOVE: 2, [reaction]: (reaction === 'LOVE' ? 3 : 1) } : { LOVE: 2 } });
    }
    if (req.path.endsWith('/vote')) {
      return json(200, { myOptionId: req.body.optionId, voteCount: 4, options: [{ id: 'o1', label: 'Simba', voteCount: 1 }, { id: 'o2', label: 'Yanga', voteCount: 3 }] });
    }
    return json(200, emptyPage);
  });
}

beforeEach(async () => {
  api();
  await tokenStore.set('refresh-0-xxxxxxxxxxxxxxxx');
  useSession.setState({ status: 'signedIn', accessToken: 'access-0', user: { id: 'u1', username: 'amina' }, onboarding: false });
  useSettings.setState({ language: 'en', theme: 'system' });
  hideToast();
  closeSheet();
});

describe('Udaku tab (§16.6 step 1)', () => {
  it('lists Rooms to join and Your rooms, with unread, Host and the verified mark; a card joins and opens the room', async () => {
    api({
      cards: [{ id: 'r1', name: 'Dar Gossip', about: null, topic: 'ENTERTAINMENT', avatarUrl: null, isVerified: true, memberCount: 1200, lastPostAt: null, host }],
      mine: [{ id: 'r2', name: 'Simba fans', avatarUrl: null, isVerified: false, memberCount: 40, isHost: true, muted: false, closed: false,
        lastPostKind: 'POLL', lastPostPreview: 'Nani atashinda?', lastPostAt: new Date().toISOString(), unreadCount: 3 }],
      counts: 1,
    });
    renderRouter(routes, { initialUrl: '/udaku' });
    expect(await screen.findByLabelText('Dar Gossip, 1200 members')).toBeTruthy();
    expect(within(screen.getByTestId('rooms-to-join')).getByTestId('verified')).toBeTruthy();
    expect(await screen.findByLabelText('Simba fans, 3 new posts')).toBeTruthy();
    expect(screen.getByText('Host')).toBeTruthy();
    // The poll is said with the poll icon in front, never an emoji in the text.
    expect(screen.getByTestId('room-row-preview')).toHaveTextContent('Nani atashinda?', { exact: true });
    expect(screen.getByTestId('room-row-poll')).toBeTruthy();
    expect(await screen.findByTestId('udaku-dot')).toBeTruthy();

    fireEvent.press(screen.getByText('Join'));
    await waitFor(() => expect(sent('PUT', '/api/v1/rooms/r1/join')).toHaveLength(1));
    expect(await screen.findByText('Habari p1')).toBeTruthy();
  });

  it('filters Rooms to join by topic; says what to do when you are in none', async () => {
    renderRouter(routes, { initialUrl: '/udaku' });
    expect(await screen.findByText("You haven't joined a room yet")).toBeTruthy();
    fireEvent.press(screen.getByTestId('topic-SPORTS'));
    await waitFor(() => expect(requests.some((r) => r.path === '/api/v1/rooms/discover' && r.url.includes('topic=SPORTS'))).toBe(true));
  });
});

describe('A room (§16.6 steps 2–4)', () => {
  it('a member sees the posts, reads the room, reacts and changes the reaction, and mutes it', async () => {
    renderRouter(routes, { initialUrl: '/r/r1' });
    expect(await screen.findByText('Habari p1')).toBeTruthy();
    expect(screen.getByText('Only the host posts here. React to join in.')).toBeTruthy();
    await waitFor(() => expect(sent('POST', '/api/v1/rooms/r1/read').length).toBeGreaterThan(0));

    fireEvent.press(screen.getByLabelText('Add a reaction'));
    fireEvent.press(within(screen.getByTestId('reaction-picker')).getByLabelText('Fire'));
    await waitFor(() => expect(sent('PUT', '/api/v1/room-posts/p1/reaction').at(-1)?.body).toEqual({ reaction: 'FIRE' }));
    fireEvent.press(await screen.findByLabelText('Fire, 1 person'));
    await waitFor(() => expect(sent('DELETE', '/api/v1/room-posts/p1/reaction')).toHaveLength(1));

    fireEvent.press(screen.getByLabelText('Notifications for this room'));
    await waitFor(() => expect(sent('PUT', '/api/v1/rooms/r1/mute')).toHaveLength(1));
  });

  it('votes in a poll and then shows the results', async () => {
    api({ posts: [poll] });
    renderRouter(routes, { initialUrl: '/r/r1' });
    expect(await screen.findByText('Vote to see the results')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Vote for Yanga'));
    await waitFor(() => expect(sent('POST', '/api/v1/room-posts/p-poll/vote').at(-1)?.body).toEqual({ optionId: 'o2' }));
    expect(await screen.findByLabelText('Yanga, 75 percent')).toBeTruthy();
    // Your vote is marked with the check icon, not a ✓ in the text.
    expect(within(screen.getByLabelText('Yanga, 75 percent')).getByTestId('poll-my-vote')).toBeTruthy();
    expect(screen.getByText('Yanga')).toBeTruthy(); // the label alone, nothing appended
    expect(screen.getByText('4 votes')).toBeTruthy();
  });

  it('a visitor joins from the bottom bar and cannot react; ⋯ offers Share and Report', async () => {
    api({ theRoom: room({ isMember: false, isVerified: true }) });
    renderRouter(routes, { initialUrl: '/r/r1' });
    expect(await screen.findByText('Habari p1')).toBeTruthy();
    expect(screen.queryByLabelText('Add a reaction')).toBeNull();
    expect(screen.getAllByTestId('verified').length).toBeGreaterThan(0);
    fireEvent.press(screen.getByLabelText('Room options'));
    expect(sheetOptions()).toEqual(['Share room', 'Report', 'Cancel']);
    closeSheet();
    fireEvent.press(screen.getByText('Join room'));
    await waitFor(() => expect(sent('PUT', '/api/v1/rooms/r1/join')).toHaveLength(1));
    expect(await screen.findByText('Only the host posts here. React to join in.')).toBeTruthy();
  });

  it('shows photo and video posts, named after the host, and a visitor joins', async () => {
    const media = (id: string, kind: 'IMAGE' | 'VIDEO') => ({
      id, kind, blurhash: null, url: `https://cdn.test/${id}`, thumbUrl: null, posterUrl: kind === 'VIDEO' ? `https://cdn.test/${id}.jpg` : null,
      durationMs: kind === 'VIDEO' ? 12_000 : null, width: 1080, height: 1080,
    });
    api({
      theRoom: room({ isMember: false }),
      posts: [post('p-photo', { kind: 'PHOTO', body: null, media: [media('m1', 'IMAGE')] }),
        post('p-video', { kind: 'VIDEO', body: null, media: [media('m2', 'VIDEO')] })],
    });
    renderRouter(routes, { initialUrl: '/r/r1' });
    expect(await screen.findByLabelText('Photo by juma')).toBeTruthy();
    expect(screen.getByLabelText('Video by juma')).toBeTruthy();
    fireEvent.press(screen.getByText('Join room'));
    expect(await screen.findByText('Only the host posts here. React to join in.')).toBeTruthy();
    expect(screen.getByLabelText('Photo by juma')).toBeTruthy();
  });

  it('a closed room says so, and tells its host why', async () => {
    api({ theRoom: room({ closed: true, isHost: true, closedReason: 'Spreading rumours' }) });
    renderRouter(routes, { initialUrl: '/r/r1' });
    expect(await screen.findByText('This room was closed for breaking the rules')).toBeTruthy();
    expect(screen.getByText('Reason: Spreading rumours')).toBeTruthy();
    expect(sent('GET', '/api/v1/rooms/r1/posts')).toHaveLength(0);
    expect(screen.queryByLabelText('Post an update…')).toBeNull();
  });
});

describe('The host (§16.6 steps 5–6)', () => {
  it('posts text from the composer with an Idempotency-Key; sees a hidden post with the reason', async () => {
    api({ theRoom: room({ isHost: true }), posts: [post('p1', { status: 'HIDDEN', hiddenReason: 'False rumour' })] });
    renderRouter(routes, { initialUrl: '/r/r1' });
    expect(await screen.findByText('Hidden by Kidili: False rumour')).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText('Post an update…'), 'Mechi ni leo!');
    fireEvent.press(screen.getByLabelText('Post'));
    await waitFor(() => expect(sent('POST', '/api/v1/rooms/r1/posts')).toHaveLength(1));
    const [create] = sent('POST', '/api/v1/rooms/r1/posts');
    expect(create!.body).toEqual({ kind: 'TEXT', body: 'Mechi ni leo!' });
    expect(create!.headers['idempotency-key']).toMatch(/^room-/);
    expect(sent('POST', '/api/v1/rooms/r1/read')).toHaveLength(0); // the host's own posts are read
  });

  it('posts a poll of different options, then is back in the room', async () => {
    api({ theRoom: room({ isHost: true }) });
    renderRouter(routes, { initialUrl: '/r/r1' });
    fireEvent.press(await screen.findByTestId('room-new-poll'));
    fireEvent.changeText(await screen.findByTestId('poll-question'), 'Nani atashinda?');
    fireEvent.changeText(screen.getByTestId('poll-option-0'), 'Simba');
    fireEvent.changeText(screen.getByTestId('poll-option-1'), 'simba');
    expect(screen.getByText('Each option must be different.')).toBeTruthy();
    fireEvent.changeText(screen.getByTestId('poll-option-1'), 'Yanga');
    fireEvent.press(screen.getByText('Add an option'));
    fireEvent.changeText(screen.getByTestId('poll-option-2'), 'Azam');
    fireEvent.press(screen.getByTestId('poll-post'));
    await waitFor(() => expect(sent('POST', '/api/v1/rooms/r1/posts').at(-1)?.body)
      .toEqual({ kind: 'POLL', body: 'Nani atashinda?', pollOptions: ['Simba', 'Yanga', 'Azam'] }));
    expect(await screen.findByLabelText('Post an update…')).toBeTruthy();
  });

  it('starts a room with a topic and opens it', async () => {
    renderRouter(routes, { initialUrl: '/room/new' });
    fireEvent.changeText(await screen.findByTestId('room-name'), 'Simba fans');
    expect(screen.getByTestId('room-create').props.accessibilityState).toMatchObject({ disabled: true });
    fireEvent.press(screen.getByTestId('room-topic-SPORTS'));
    fireEvent(screen.getByTestId('room-listed'), 'valueChange', false);
    fireEvent.press(screen.getByTestId('room-create'));
    await waitFor(() => expect(sent('POST', '/api/v1/rooms').at(-1)?.body).toEqual({ name: 'Simba fans', topic: 'SPORTS', isListed: false }));
    expect(await screen.findByText('Post the first update: only you post here.')).toBeTruthy();
  });

  it('bans a member from the members list, after a confirm', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((...args: unknown[]) => {
      const buttons = args[2] as { text: string; onPress?: () => void }[];
      buttons.find((b) => b.text === 'Ban')?.onPress?.();
    });
    renderRouter(routes, { initialUrl: '/room/members/r1' });
    fireEvent.press(await screen.findByLabelText('Options for @neema'));
    pressSheet('Ban');
    await waitFor(() => expect(sent('POST', '/api/v1/rooms/r1/members/m1/ban')).toHaveLength(1));
    alert.mockRestore();
  });
});
