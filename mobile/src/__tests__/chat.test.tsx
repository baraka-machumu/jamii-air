// Kidili K5.4 against a stubbed API and a fake live connection: Chat (App Flow §16.7; BR-CH-01…10).
// The Chats list and its filters, a conversation (ticks, read on open, send, a failed send retried
// with the same client id), requests (Accept, and the sender's one message), live events (a new
// message, typing), a photo with a caption, Message on a profile and a reply to a story.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { tokenStore } from '@/auth/tokenStore';
import { useOutbox } from '@/chat/outbox';
import { photoRatio } from '@/components/chat/Conversation';
import { closeSheet } from '@/components/Sheet';
import { hideToast } from '@/components/Toast';
import { useHomeSection } from '@/stores/home';
import { useSession } from '@/stores/session';
import { useSettings } from '@/stores/settings';
import { emptyPage, json, me, type StubRequest, stubApi } from '@/test/api';
import { routes } from '@/test/routes';

// Each test renders the whole router and a chat; in the full parallel run that can pass 15 s.
jest.setTimeout(30_000);

jest.mock('@expo-google-fonts/nunito', () => ({ useFonts: () => [true], Nunito_800ExtraBold: 1 }));
jest.mock('@/auth/tokenStore', () => jest.requireActual('@/test/memoryTokenStore'));

// The live connection: records what the app emits and lets a test play the server's events.
const mockHandlers: Record<string, (payload: unknown) => void> = {};
const mockEmit = jest.fn();
jest.mock('socket.io-client', () => ({
  io: jest.fn(() => ({
    on: (event: string, handler: (payload: unknown) => void) => { mockHandlers[event] = handler; },
    emit: (...args: unknown[]) => mockEmit(...args),
    disconnect: jest.fn(),
  })),
}));
// A photo from the library, uploaded as media-1.
jest.mock('@/media/pickImage', () => ({
  ...jest.requireActual('@/media/pickImage'),
  pickImage: jest.fn(async () => ({ uri: 'file:///beach.jpg', width: 3000, height: 4000 })),
}));
jest.mock('@/media/upload', () => ({
  ...jest.requireActual('@/media/upload'),
  prepareImage: jest.fn(async (uri: string) => ({ uri, width: 1080, height: 1440 })),
  uploadImage: jest.fn(async () => 'media-1'),
}));

const serverSends = (event: string, payload: unknown) => act(() => { mockHandlers[event]?.(payload); });

const juma = { id: 'id-2', username: 'juma', displayName: 'Juma M', avatarUrl: null };

const message = (id: string, extra: object = {}) => ({
  id, conversationId: 'c1', senderId: 'id-2', clientId: `client-${id}`, kind: 'TEXT', body: `Text ${id}`, deleted: false,
  photo: null, post: null, story: null, createdAt: new Date().toISOString(), ...extra,
});

const head = (extra: object = {}) => ({
  conversationId: 'c1', other: juma, myState: 'ACTIVE', theirState: 'ACTIVE', muted: false, unreadCount: 1,
  theirReadUpTo: null, theirDeliveredUpTo: null, canSend: true, blocked: false, ...extra,
});

const summary = (extra: object = {}) => ({
  id: 'c1', other: juma, state: 'ACTIVE', unreadCount: 2, muted: false,
  lastMessage: { id: 'm2', senderId: 'id-2', kind: 'TEXT', body: 'Uko wapi?', deleted: false },
  lastMessageAt: new Date().toISOString(), theirReadUpTo: null, theirDeliveredUpTo: null, ...extra,
});

let requests: StubRequest[];
let sendReply: (req: StubRequest) => Response;
const sent = (method: string, path: string) => requests.filter((r) => r.method === method && r.path === path);

function api({ chatHead = head(), messages = [message('m2'), message('m1', { senderId: 'u1', body: 'Habari' })], list = [summary()] } = {}) {
  requests = stubApi((req) => {
    if (req.path === '/api/v1/me') return json(200, me);
    if (req.path === '/api/v1/chats') return json(200, { items: req.url.includes('REQUESTS') ? [] : list, nextCursor: null });
    if (req.path === '/api/v1/chats/counts') return json(200, { unreadChats: 1, requests: 2 });
    if (req.path === '/api/v1/chats/with/id-2' || req.path === '/api/v1/chats/c1') return json(200, chatHead);
    if (req.path === '/api/v1/chats/c1/messages') return json(200, { items: messages, nextCursor: null });
    if (req.path === '/api/v1/chats/messages') return sendReply(req);
    if (req.path.endsWith('/read')) return json(200, { readUpTo: 'm2' });
    if (req.path.endsWith('/accept')) return json(200, { state: 'ACTIVE' });
    return json(200, emptyPage);
  });
}

beforeEach(async () => {
  sendReply = (req) => json(201, message('m3', { senderId: 'u1', body: req.body.body, clientId: req.body.clientId }));
  api();
  mockEmit.mockClear();
  await tokenStore.set('refresh-0-xxxxxxxxxxxxxxxx');
  useSession.setState({ status: 'signedIn', accessToken: 'access-0', user: { id: 'u1', username: 'amina' }, onboarding: false });
  useSettings.setState({ language: 'en', theme: 'system' });
  useHomeSection.setState({ section: 'posts' });
  useOutbox.setState({ items: [] });
  hideToast();
  closeSheet();
});

describe('Chats list (§16.7 step 1)', () => {
  it('lists chats with the last message and unread count, counts requests, dots the tab, and opens a chat', async () => {
    renderRouter(routes, { initialUrl: '/chat' });
    const list = within(await screen.findByTestId('chat-list'));
    expect(await list.findByText('Uko wapi?')).toBeTruthy();
    expect(list.getByLabelText('Juma M, 2 unread messages')).toBeTruthy();
    expect(screen.getByText('Requests (2)')).toBeTruthy();
    expect(screen.getByTestId('chat-dot')).toBeTruthy();

    fireEvent.press(list.getByLabelText('Juma M, 2 unread messages'));
    expect(await screen.findByText('Text m2')).toBeTruthy();
  });

  it('says so when there are no chats', async () => {
    api({ list: [] });
    renderRouter(routes, { initialUrl: '/chat' });
    expect(await screen.findByText('No conversations yet')).toBeTruthy();
  });
});

describe('Conversation (§16.7 steps 2–3)', () => {
  it('shows both sides, reads the chat on opening, and ticks your message as read', async () => {
    api({ chatHead: head({ theirReadUpTo: 'm1', theirDeliveredUpTo: 'm1' }) });
    renderRouter(routes, { initialUrl: '/chat/id-2' });
    expect(await screen.findByText('Text m2')).toBeTruthy();
    expect(screen.getByText('Habari')).toBeTruthy();
    expect(screen.getByTestId('tick-read')).toBeTruthy();
    expect(screen.getByTestId('tick-icon-checks')).toBeTruthy();
    await waitFor(() => expect(sent('POST', '/api/v1/chats/c1/read')).toHaveLength(1));
  });

  it('sends at once with a client id; a failed send is retried as the same message', async () => {
    let calls = 0;
    sendReply = (req) => (++calls === 1 ? json(503, { error: { code: 'SERVICE_UNAVAILABLE', message: 'x' } })
      : json(201, message('m3', { senderId: 'u1', body: req.body.body, clientId: req.body.clientId })));
    renderRouter(routes, { initialUrl: '/chat/id-2' });
    await screen.findByText('Text m2');
    fireEvent.changeText(screen.getByLabelText('Message…'), 'Niko njiani');
    fireEvent.press(screen.getByLabelText('Send'));
    expect(await screen.findByText('Not sent · Tap to retry')).toBeTruthy();

    fireEvent.press(screen.getByText('Not sent · Tap to retry'));
    await waitFor(() => expect(sent('POST', '/api/v1/chats/messages')).toHaveLength(2));
    const [first, second] = sent('POST', '/api/v1/chats/messages');
    expect(first!.body).toMatchObject({ recipientId: 'id-2', kind: 'TEXT', body: 'Niko njiani' });
    expect(second!.body.clientId).toBe(first!.body.clientId);
    expect(await screen.findByText('Niko njiani')).toBeTruthy();
    expect(screen.queryByText('Not sent · Tap to retry')).toBeNull();
  });

  it('shows a new message as it arrives, says it was delivered, and shows typing', async () => {
    renderRouter(routes, { initialUrl: '/chat/id-2' });
    await screen.findByText('Text m2');
    serverSends('typing', { conversationId: 'c1', userId: 'id-2' });
    expect(await screen.findByText('typing…')).toBeTruthy();
    serverSends('message.new', message('m9', { body: 'Nimefika!' }));
    expect(await screen.findByText('Nimefika!')).toBeTruthy();
    expect(mockEmit).toHaveBeenCalledWith('delivered');
  });

  it('a photo waits above the box for a caption, then goes with it as one message and shows at once', async () => {
    sendReply = (req) => json(201, message('m3', {
      senderId: 'u1', kind: 'PHOTO', body: req.body.body, clientId: req.body.clientId,
      photo: { id: 'media-1', status: 'UPLOADED', blurhash: null, url: null, thumbUrl: null, width: null, height: null },
    }));
    renderRouter(routes, { initialUrl: '/chat/id-2' });
    await screen.findByText('Text m2');
    fireEvent.press(screen.getByLabelText('Send a photo'));
    expect(await screen.findByTestId('chat-attachment')).toBeTruthy();
    expect(sent('POST', '/api/v1/chats/messages')).toHaveLength(0); // nothing sent on picking

    // ✕ takes it off; pick again and write a caption.
    fireEvent.press(screen.getByLabelText('Remove photo'));
    expect(screen.queryByTestId('chat-attachment')).toBeNull();
    fireEvent.press(screen.getByLabelText('Send a photo'));
    await screen.findByTestId('chat-attachment');
    fireEvent.changeText(screen.getByLabelText('Add a caption…'), 'Ufukweni leo');
    fireEvent.press(screen.getByLabelText('Send'));

    await waitFor(() => expect(sent('POST', '/api/v1/chats/messages')).toHaveLength(1));
    expect(sent('POST', '/api/v1/chats/messages')[0]!.body).toMatchObject({ kind: 'PHOTO', mediaId: 'media-1', body: 'Ufukweni leo' });
    expect(screen.queryByTestId('chat-attachment')).toBeNull();
    expect(await screen.findByText('Ufukweni leo')).toBeTruthy();
    // The server's copy is not ready yet: your photo shows from the phone, not an empty box.
    await waitFor(() => expect(screen.queryByText('Sending…')).toBeNull());
    expect(screen.queryByTestId('chat-photo-waiting')).toBeNull();
    expect(screen.getByLabelText('Photo')).toBeTruthy();
  });

  it('a photo from them shows its caption, and waits in a photo-sized box until it is ready', async () => {
    api({ messages: [message('m4', { kind: 'PHOTO', body: 'Tazama!', photo: { id: 'p4', status: 'PROCESSING', blurhash: null, url: null, thumbUrl: null, width: 1080, height: 1920 } })] });
    renderRouter(routes, { initialUrl: '/chat/id-2' });
    expect(await screen.findByText('Tazama!')).toBeTruthy();
    expect(screen.getByTestId('chat-photo-waiting')).toHaveStyle({ width: 220 });
    expect(screen.getByText('Photo on its way…')).toBeTruthy();
  });
});

describe('photoRatio', () => {
  it('keeps a photo between 3:5 and 16:9 so one photo never fills the chat', () => {
    expect(photoRatio(1080, 1920)).toBeCloseTo(3 / 5);
    expect(photoRatio(4000, 1000)).toBeCloseTo(16 / 9);
    expect(photoRatio(1000, 1000)).toBe(1);
    expect(photoRatio(null, null)).toBeCloseTo(4 / 5);
  });
});

describe('Requests (§16.7 step 5; BR-CH-04)', () => {
  it('a request asks you to Accept, Delete or Block; Accept moves it to your chats', async () => {
    api({ chatHead: head({ myState: 'REQUESTED' }) });
    renderRouter(routes, { initialUrl: '/chat/id-2' });
    const banner = within(await screen.findByTestId('chat-request'));
    expect(banner.getByText('juma wants to send you a message')).toBeTruthy();
    fireEvent.press(banner.getByText('Accept'));
    await waitFor(() => expect(sent('POST', '/api/v1/chats/c1/accept')).toHaveLength(1));
    await waitFor(() => expect(screen.queryByTestId('chat-request')).toBeNull());
  });

  it('your own request waits: no composer until they accept', async () => {
    api({ chatHead: head({ theirState: 'REQUESTED', canSend: false }) });
    renderRouter(routes, { initialUrl: '/chat/id-2' });
    expect(await screen.findByTestId('chat-waiting')).toBeTruthy();
    expect(screen.queryByLabelText('Message…')).toBeNull();
    serverSends('request.accepted', { conversationId: 'c1' });
    expect(await screen.findByLabelText('Message…')).toBeTruthy();
  });
});

describe('Elsewhere', () => {
  it('a story reply goes to its author as a chat message with the story', async () => {
    const story = {
      id: 's1', text: null, author: juma, viewedByMe: true, likedByMe: false, viewCount: null, likeCount: null, isMine: false,
      media: { id: 'ms1', kind: 'IMAGE', blurhash: null, url: 'http://media/s1.webp', posterUrl: null, durationMs: null, width: 1080, height: 1920 },
      createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    };
    const base = global.fetch;
    global.fetch = jest.fn(async (url: string, init?: RequestInit) => (String(url).includes('/users/id-2/stories')
      ? json(200, { items: [story] }) : (base as jest.Mock)(url, init))) as unknown as typeof fetch;
    renderRouter(routes, { initialUrl: '/story/id-2' });
    fireEvent.changeText(await screen.findByTestId('story-reply'), 'Safi sana!');
    fireEvent.press(screen.getByLabelText('Send'));
    await waitFor(() => expect(sent('POST', '/api/v1/chats/messages')).toHaveLength(1));
    expect(sent('POST', '/api/v1/chats/messages')[0]!.body).toMatchObject({ recipientId: 'id-2', kind: 'STORY_REPLY', storyId: 's1', body: 'Safi sana!' });
  });
});
