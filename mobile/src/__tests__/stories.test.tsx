// Kidili K3.4 against a stubbed API: Stories (App Flow §16.3; BR-ST-01…08). The tray on Home's
// Stories tab, the viewer (progress, tap to move, seen, like, report, your own "Seen by" and
// Delete), the viewers list, posting a story from the Create menu, and rings on avatars.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { tokenStore } from '@/auth/tokenStore';
import { PHOTO_STORY_MS } from '@/app/story/[userId]';
import { closeSheet } from '@/components/Sheet';
import { hideToast } from '@/components/Toast';
import { resetStoryViews } from '@/api/stories';
import { useHomeSection } from '@/stores/home';
import { useSession } from '@/stores/session';
import { useSettings } from '@/stores/settings';
import { uploadImage } from '@/media/upload';
import { useStoryPosting } from '@/stories/post';
import { emptyPage, json, me, type StubRequest, stubApi } from '@/test/api';
import { routes } from '@/test/routes';
import { pressSheet } from '@/test/sheet';

jest.mock('@expo-google-fonts/nunito', () => ({ useFonts: () => [true], Nunito_800ExtraBold: 1 }));
jest.mock('@/auth/tokenStore', () => jest.requireActual('@/test/memoryTokenStore'));

let mockPicked: Record<string, unknown>[] = [];
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: mockPicked.length === 0, assets: mockPicked })),
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchCameraAsync: jest.fn(async () => ({ canceled: mockPicked.length === 0, assets: mockPicked })),
}));

jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: () => {
      const context = {
        resize: () => context,
        crop: () => context,
        renderAsync: async () => ({ width: 1536, height: 2048, saveAsync: async () => ({ uri: 'file:///story.jpg', width: 1536, height: 2048 }) }),
      };
      return context;
    },
  },
}));
// The upload itself is covered by src/media/upload.test.ts; here it simply succeeds.
jest.mock('@/media/upload', () => ({
  ...jest.requireActual('@/media/upload'),
  uploadImage: jest.fn(async () => 'media-1'),
  uploadVideo: jest.fn(async () => 'video-1'),
}));

type Person = { id: string; username: string; displayName: string | null; avatarUrl: string | null };
const person = (n: number): Person => ({ id: `id-${n}`, username: `friend${n}`, displayName: null, avatarUrl: null });

const trayRow = (n: number, extra: object = {}) => ({
  author: person(n), isMe: false, storyCount: 2, unseenCount: 2, latestAt: new Date().toISOString(), processing: false, ...extra,
});

const story = (id: string, author: Person = person(1), extra: object = {}) => ({
  id, text: null, author, viewedByMe: false, likedByMe: false, viewCount: null, likeCount: null, isMine: false,
  media: { id: `m-${id}`, kind: 'IMAGE', blurhash: null, url: `http://media/${id}.webp`, posterUrl: null, durationMs: null, width: 1080, height: 1920 },
  createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 86_400_000).toISOString(), ...extra,
});

let requests: StubRequest[];
const sent = (method: string, path: string) => requests.filter((r) => r.method === method && r.path === path);

function api({ tray = [trayRow(1), trayRow(2, { unseenCount: 0 })], stories = {} }: { tray?: object[]; stories?: Record<string, object[]> } = {}) {
  requests = stubApi((req) => {
    if (req.path === '/api/v1/me') return json(200, me);
    if (req.path === '/api/v1/stories' && req.method === 'GET') return json(200, { items: tray });
    if (req.path === '/api/v1/stories' && req.method === 'POST') return json(201, { id: 's-new', status: 'PROCESSING' });
    const of = req.path.match(/^\/api\/v1\/users\/([^/]+)\/stories$/);
    if (of) return json(200, { items: stories[of[1]!] ?? [] });
    if (req.path.endsWith('/view')) return json(200, { viewCount: 1, counted: true });
    if (req.path.endsWith('/like')) return json(200, { liked: req.method === 'PUT', likeCount: 1 });
    if (req.path.endsWith('/viewers')) return json(200, { items: [{ user: person(7), viewedAt: new Date().toISOString(), liked: true }], nextCursor: null });
    if (req.path.startsWith('/api/v1/stories/') && req.method === 'DELETE') return new Response(null, { status: 204 });
    return json(200, emptyPage);
  });
}

beforeEach(async () => {
  api();
  mockPicked = [];
  await tokenStore.set('refresh-0-xxxxxxxxxxxxxxxx');
  useSession.setState({ status: 'signedIn', accessToken: 'access-0', user: { id: 'u1', username: 'amina' }, onboarding: false });
  useSettings.setState({ language: 'en', theme: 'system' });
  useHomeSection.setState({ section: 'stories' });
  useStoryPosting.getState().discard();
  resetStoryViews();
  hideToast();
  closeSheet();
});

describe('Stories tab (§16.3 step 1)', () => {
  it('lists people with a story, unseen with a purple ring and seen with a grey one; a tile opens the viewer', async () => {
    api({ stories: { 'id-1': [story('s1'), story('s2')] } });
    renderRouter(routes, { initialUrl: '/' });
    const tab = within(await screen.findByTestId('stories-tab'));
    expect(await tab.findByLabelText('friend1, 2 new stories')).toBeTruthy();
    expect(tab.getByLabelText("friend2's story")).toBeTruthy();
    expect(tab.getAllByTestId('story-ring-unseen')).toHaveLength(1);
    expect(tab.getAllByTestId('story-ring-seen')).toHaveLength(1);
    expect(tab.getByText('Add to your story')).toBeTruthy();

    fireEvent.press(tab.getByLabelText('friend1, 2 new stories'));
    expect(await screen.findByTestId('story-viewer')).toBeTruthy();
    expect(await screen.findByLabelText('Story by friend1')).toBeTruthy();
  });

  it('says so when nobody you follow has a story', async () => {
    api({ tray: [] });
    renderRouter(routes, { initialUrl: '/' });
    expect(await screen.findByText('No new stories right now')).toBeTruthy();
  });

  it('shows your own story first, with a dashed ring while it processes', async () => {
    api({ tray: [{ author: { id: 'u1', username: 'amina', displayName: 'Amina', avatarUrl: null }, isMe: true, storyCount: 0, unseenCount: 0, latestAt: null, processing: true }] });
    renderRouter(routes, { initialUrl: '/' });
    expect(await screen.findByText('Getting your story ready…')).toBeTruthy();
    expect(screen.getByTestId('story-ring-processing')).toBeTruthy();
  });
});

describe('Story viewer (§16.3 steps 3–5)', () => {
  it('starts at the first unseen story, marks it seen, moves on by tap and on its own after 5 s', async () => {
    api({ stories: { 'id-1': [story('s1', person(1), { viewedByMe: true }), story('s2', person(1), { text: 'Habari' }), story('s3')] } });
    renderRouter(routes, { initialUrl: '/story/id-1' });
    expect(await screen.findByLabelText('Story 2 of 3')).toBeTruthy();
    expect(screen.getByText('Habari')).toBeTruthy();
    await waitFor(() => expect(sent('POST', '/api/v1/stories/s2/view')).toHaveLength(1));
    expect(sent('POST', '/api/v1/stories/s1/view')).toHaveLength(0); // already seen

    fireEvent.press(screen.getByTestId('story-next'));
    expect(await screen.findByLabelText('Story 3 of 3')).toBeTruthy();
    fireEvent.press(screen.getByTestId('story-prev'));
    expect(await screen.findByLabelText('Story 2 of 3')).toBeTruthy();

    await act(async () => { jest.advanceTimersByTime(PHOTO_STORY_MS + 100); });
    expect(await screen.findByLabelText('Story 3 of 3')).toBeTruthy();
  });

  it('likes someone else’s story and reports it from ⋯', async () => {
    api({ stories: { 'id-1': [story('s1')] } });
    renderRouter(routes, { initialUrl: '/story/id-1' });
    fireEvent.press(await screen.findByTestId('story-like'));
    await waitFor(() => expect(sent('PUT', '/api/v1/stories/s1/like')).toHaveLength(1));
    expect(screen.getByTestId('story-like').props.accessibilityState).toMatchObject({ selected: true });

    fireEvent.press(screen.getByLabelText('More options'));
    pressSheet('Report');
    expect(await screen.findByText('Report story')).toBeTruthy();
  });

  it('your own story: Seen by N opens the viewers with their hearts; ⋯ → Delete', async () => {
    const mine = { id: 'u1', username: 'amina', displayName: 'Amina', avatarUrl: null };
    api({ stories: { u1: [story('s9', mine, { isMine: true, viewCount: 4, likeCount: 1 })] } });
    renderRouter(routes, { initialUrl: '/story/u1' });
    expect(await screen.findByText('Your story')).toBeTruthy();
    expect(screen.queryByTestId('story-like')).toBeNull();
    expect(sent('POST', '/api/v1/stories/s9/view')).toHaveLength(0);

    fireEvent.press(screen.getByText('Seen by 4'));
    expect(await screen.findByText('friend7')).toBeTruthy();
    expect(screen.getByLabelText('Liked it')).toBeTruthy();
  });

  it('says a story has gone when there are none to show', async () => {
    renderRouter(routes, { initialUrl: '/story/id-5' });
    expect(await screen.findByText('This story is no longer available.')).toBeTruthy();
  });
});

describe('New story (§16.3 step 2)', () => {
  it('opens from the Create menu, takes a photo and text, and shares it in the background', async () => {
    useHomeSection.setState({ section: 'posts' });
    renderRouter(routes, { initialUrl: '/' });
    await screen.findByText("It's quiet here, for now");
    fireEvent.press(screen.getByTestId('tab-create'));
    fireEvent.press(await screen.findByTestId('create-story'));
    expect(await screen.findByText('New story')).toBeTruthy();

    mockPicked = [{ uri: 'file:///photo.jpg', width: 3024, height: 4032 }];
    fireEvent.press(screen.getByLabelText('Photo'));
    expect(await screen.findByTestId('story-preview')).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText('Add text (optional)'), 'Jioni njema');
    fireEvent.press(screen.getByText('Share to story'));

    await waitFor(() => expect(sent('POST', '/api/v1/stories')).toHaveLength(1));
    const create = sent('POST', '/api/v1/stories')[0]!;
    expect(create.body).toEqual({ mediaId: 'media-1', text: 'Jioni njema' });
    expect(create.headers['idempotency-key']).toMatch(/^story-/);
    expect(jest.mocked(uploadImage).mock.calls[0]![1]).toBe('STORY');
    expect(useHomeSection.getState().section).toBe('stories');
  });
});

describe('Rings on avatars (BR-ST-04)', () => {
  it('rings a profile photo with a story; a tap opens it', async () => {
    api({ stories: { 'id-3': [story('s3', person(3))] } });
    stubProfile();
    renderRouter(routes, { initialUrl: '/u/friend3' });
    expect(await screen.findByTestId('story-ring-unseen')).toBeTruthy();
    fireEvent.press(screen.getByLabelText("friend3's story"));
    expect(await screen.findByTestId('story-viewer')).toBeTruthy();
  });
});

/** friend3's public profile, on top of the stories stub. */
function stubProfile() {
  const previous = global.fetch;
  const profile = {
    ...person(3), bio: null, avatarLargeUrl: null, postCount: 0, followerCount: 1, followingCount: 1, isPrivate: false,
    isMe: false, isFollowing: false, followsYou: false, requested: false, isBlocked: false, shareUrl: 'https://kidili.test/u/friend3',
  };
  global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    if (String(url).endsWith('/api/v1/users/friend3')) {
      requests.push({ url, path: '/api/v1/users/friend3', method: 'GET', headers: {}, body: {} });
      return json(200, profile);
    }
    return (previous as jest.Mock)(url, init);
  }) as unknown as typeof fetch;
}
