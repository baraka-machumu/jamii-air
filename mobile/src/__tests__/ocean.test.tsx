// Kidili K2.3 against a stubbed API: The Ocean on Home (App Flow §16.4; BR-OC-01…05). One video
// plays and only the next one is held ready; swiping moves both on; 2 s of play is one view; a tap
// toggles the sound; the rail follows, likes, saves and opens the comments sheet (K2.3b); the states.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { useVideoPlayer } from 'expo-video';
import { renderRouter } from 'expo-router/testing-library';
import { tokenStore } from '@/auth/tokenStore';
import { closeComments } from '@/components/CommentsSheet';
import { closeSheet } from '@/components/Sheet';
import { hideToast } from '@/components/Toast';
import { resetLikes } from '@/engagement/likes';
import { resetSaves } from '@/engagement/saves';
import { resetViews, VIEW_AFTER_MS } from '@/engagement/views';
import { useActiveVideo } from '@/media/activeVideo';
import { useFollowStore } from '@/people/follow';
import { useHomeSection } from '@/stores/home';
import { useSession } from '@/stores/session';
import { useSettings } from '@/stores/settings';
import { apiError, emptyPage, json, me, type StubRequest, stubApi } from '@/test/api';
import { routes } from '@/test/routes';

jest.mock('@expo-google-fonts/nunito', () => ({ useFonts: () => [true], Nunito_800ExtraBold: 1 }));
jest.mock('@/auth/tokenStore', () => jest.requireActual('@/test/memoryTokenStore'));

const PAGE = { width: 400, height: 800 };

const video = (n: number, extra: object = {}) => ({
  id: `v${n}`, status: 'PUBLISHED', type: 'VIDEO', caption: `Wave ${n} #bahari`, likeCount: 4, commentCount: 2, viewCount: 1200,
  likedByMe: false, savedByMe: false, isMine: false, followingAuthor: false,
  author: { id: `id-${n}`, username: `diver${n}`, displayName: null, avatarUrl: null },
  media: [{
    id: `m${n}`, kind: 'VIDEO', blurhash: null, url: `http://media/${n}.mp4`, thumbUrl: null,
    posterUrl: `http://media/${n}.webp`, durationMs: 12_000, width: 720, height: 1280,
  }],
  shareUrl: `https://kidili.test/p/v${n}`, createdAt: new Date().toISOString(), ...extra,
});

type MockPlayer = { muted: boolean; play: jest.Mock; pause: jest.Mock; mockEmit: (name: string, payload: unknown) => void };

/** The latest player made for each video URL. */
function players(): Map<string, MockPlayer> {
  const mock = jest.mocked(useVideoPlayer);
  const byUrl = new Map<string, MockPlayer>();
  mock.mock.calls.forEach((call, i) => byUrl.set(call[0] as string, mock.mock.results[i]!.value as MockPlayer));
  return byUrl;
}

let requests: StubRequest[];
const sent = (method: string, path: string) => requests.filter((r) => r.method === method && r.path === path);
const page = (id: string) => within(screen.getByTestId(`ocean-page-${id}`));

function api(items: object[] = [video(1), video(2), video(3)], overrides: (req: StubRequest) => Response | undefined = () => undefined) {
  requests = stubApi((req) => {
    const custom = overrides(req);
    if (custom) return custom;
    if (req.path === '/api/v1/me') return json(200, me);
    if (req.path === '/api/v1/ocean') return json(200, { items, nextCursor: null });
    if (req.path.endsWith('/view')) return json(200, { viewCount: 1201, counted: true });
    if (req.path.endsWith('/like')) return json(200, { liked: req.method === 'PUT', likeCount: 5 });
    if (req.path.endsWith('/save')) return json(200, { saved: req.method === 'PUT' });
    if (req.path.endsWith('/follow')) return json(200, { following: true, requested: false });
    return json(200, emptyPage);
  });
}

/** Home on The Ocean, laid out as a phone would. */
async function openOcean() {
  renderRouter(routes, { initialUrl: '/' });
  const root = await screen.findByTestId('ocean-root');
  fireEvent(root, 'layout', { nativeEvent: { layout: { x: 0, y: 0, ...PAGE } } });
  await screen.findByTestId('ocean-video-v1');
}

/** Settle the pager on page `n` (0-based), as a swipe does. */
function swipeTo(n: number) {
  fireEvent.scroll(screen.getByTestId('ocean'), {
    nativeEvent: {
      contentOffset: { x: 0, y: n * PAGE.height }, contentSize: { ...PAGE, height: PAGE.height * 3 },
      layoutMeasurement: PAGE,
    },
  });
}

beforeEach(async () => {
  api();
  jest.mocked(useVideoPlayer).mockClear();
  await tokenStore.set('refresh-0-xxxxxxxxxxxxxxxx');
  useSession.setState({ status: 'signedIn', accessToken: 'access-0', user: { id: 'u1', username: 'amina' }, onboarding: false });
  useSettings.setState({ language: 'en', theme: 'system' });
  useHomeSection.setState({ section: 'ocean' });
  useActiveVideo.getState().stopAll();
  useFollowStore.setState({ chosen: {}, pending: {} });
  resetLikes();
  resetSaves();
  resetViews();
  hideToast();
  closeSheet();
  closeComments();
});

describe('The Ocean (§16.4)', () => {
  it('plays the first video with sound and holds only the next one ready (BR-OC-02, 05)', async () => {
    await openOcean();
    const made = players();
    expect([...made.keys()].sort()).toEqual(['http://media/1.mp4', 'http://media/2.mp4']);
    expect(made.get('http://media/1.mp4')!.play).toHaveBeenCalled();
    expect(made.get('http://media/1.mp4')!.muted).toBe(false);
    expect(made.get('http://media/2.mp4')!.play).not.toHaveBeenCalled();
    expect(made.get('http://media/2.mp4')!.pause).toHaveBeenCalled();
    expect(useActiveVideo.getState().playing).toMatchObject({ key: 'ocean', postId: 'v1' });

    // The rail and the caption of the video on screen; the bar below turns dark.
    expect(page('v1').getByText('Wave 1 #bahari', { exact: false })).toBeTruthy();
    expect(page('v1').getByText('1.2K views')).toBeTruthy();
    expect(page('v1').getByRole('button', { name: 'Follow diver1' })).toBeTruthy();
    expect(screen.getByTestId('tab-bar').props.style).toEqual(expect.arrayContaining([expect.objectContaining({ backgroundColor: '#0B0A0D' })]));
  });

  it('moves playback and the preload on when swiped (BR-OC-02)', async () => {
    await openOcean();
    jest.mocked(useVideoPlayer).mockClear();
    swipeTo(1);
    await waitFor(() => expect(useActiveVideo.getState().playing).toMatchObject({ postId: 'v2' }));
    const made = players();
    // Video 2 kept its (preloaded) player and now plays; video 3 gets one, paused; video 1's is gone.
    expect(made.has('http://media/1.mp4')).toBe(false);
    expect(made.get('http://media/3.mp4')!.play).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByTestId('ocean-muted')).toBeNull());
  });

  it('counts a view after 2 s of play, once (BR-OC-04)', async () => {
    await openOcean();
    const first = players().get('http://media/1.mp4')!;
    act(() => first.mockEmit('playingChange', { isPlaying: true }));
    await act(async () => { jest.advanceTimersByTime(VIEW_AFTER_MS - 100); });
    expect(sent('POST', '/api/v1/posts/v1/view')).toHaveLength(0);
    await act(async () => { jest.advanceTimersByTime(200); });
    await waitFor(() => expect(sent('POST', '/api/v1/posts/v1/view')).toHaveLength(1));

    // Paused and played again: the server already knows.
    act(() => first.mockEmit('playingChange', { isPlaying: false }));
    act(() => first.mockEmit('playingChange', { isPlaying: true }));
    await act(async () => { jest.advanceTimersByTime(VIEW_AFTER_MS * 2); });
    expect(sent('POST', '/api/v1/posts/v1/view')).toHaveLength(1);
  });

  it('does not count a video swiped away before 2 s', async () => {
    await openOcean();
    act(() => players().get('http://media/1.mp4')!.mockEmit('playingChange', { isPlaying: true }));
    await act(async () => { jest.advanceTimersByTime(1000); });
    swipeTo(1);
    await act(async () => { jest.advanceTimersByTime(VIEW_AFTER_MS); });
    expect(sent('POST', '/api/v1/posts/v1/view')).toHaveLength(0);
  });

  it('toggles the sound with a tap on the video', async () => {
    await openOcean();
    fireEvent.press(screen.getByTestId('ocean-video-v1'));
    expect(players().get('http://media/1.mp4')!.muted).toBe(true);
    expect(screen.getByTestId('ocean-muted')).toBeTruthy();
    fireEvent.press(screen.getByTestId('ocean-video-v1'));
    expect(players().get('http://media/1.mp4')!.muted).toBe(false);
  });

  it('follows from the +, likes and saves from the rail', async () => {
    await openOcean();
    fireEvent.press(screen.getByRole('button', { name: 'Follow diver1' }));
    await waitFor(() => expect(sent('PUT', '/api/v1/users/id-1/follow')).toHaveLength(1));
    expect(screen.queryByRole('button', { name: 'Follow diver1' })).toBeNull();

    fireEvent.press(page('v1').getByRole('button', { name: 'Like' }));
    expect(page('v1').getByText('5')).toBeTruthy();
    await waitFor(() => expect(sent('PUT', '/api/v1/posts/v1/like')).toHaveLength(1));

    fireEvent.press(screen.getByTestId('save-v1'));
    await waitFor(() => expect(sent('PUT', '/api/v1/posts/v1/save')).toHaveLength(1));

  });

  it('opens the comments as a sheet over the video, which plays on (§16.4 step 5)', async () => {
    api(undefined, (req) => (req.path === '/api/v1/posts/v1/comments'
      ? json(200, { items: [{
        id: 'c1', body: 'Nice wave', author: { id: 'id-9', username: 'juma', displayName: null, avatarUrl: null },
        canDelete: false, replyCount: 0, createdAt: new Date().toISOString(),
      }], nextCursor: null })
      : undefined));
    await openOcean();
    fireEvent.press(page('v1').getByRole('button', { name: 'Comments' }));

    const sheet = within(await screen.findByTestId('comments-sheet'));
    expect(await sheet.findByText('Nice wave', { exact: false })).toBeTruthy();
    expect(sheet.getByLabelText('Add a comment…')).toBeTruthy();
    // No screen was opened: Home keeps focus and the video keeps playing.
    expect(useActiveVideo.getState().playing).toMatchObject({ key: 'ocean', postId: 'v1' });

    // A comment's menu opens over the comments, and leaves them there when cancelled.
    fireEvent(sheet.getByText('Nice wave', { exact: false }), 'longPress');
    const menu = within(await screen.findByTestId('sheet'));
    fireEvent.press(menu.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByTestId('comments-sheet')).toBeTruthy();

    fireEvent.press(sheet.getByRole('button', { name: 'Close' }));
    expect(screen.queryByTestId('comments-sheet')).toBeNull();
    expect(useActiveVideo.getState().playing).toMatchObject({ postId: 'v1' });
  });

  it('goes back to Posts when Home is tapped again, or the app is left (found on UAT 2026-11-03)', async () => {
    await openOcean();
    fireEvent.press(screen.getByTestId('tab-index'));
    expect(useHomeSection.getState().section).toBe('posts');
    expect(await screen.findByText("It's quiet here, for now")).toBeTruthy();
    expect(screen.queryByTestId('ocean-root')).toBeNull();
  });

  it('shows no + on your own video or on someone you follow', async () => {
    api([video(1, { isMine: true }), video(2, { followingAuthor: true })]);
    await openOcean();
    expect(screen.queryByRole('button', { name: 'Follow diver1' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Follow diver2' })).toBeNull();
  });

  it("says so when a video can't play, and tries again", async () => {
    await openOcean();
    const first = players().get('http://media/1.mp4')!;
    act(() => first.mockEmit('statusChange', { status: 'error' }));
    expect(screen.getByText("Couldn't play")).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(players().get('http://media/1.mp4')).not.toBe(first));
  });

  it('invites a first video when the Ocean is empty', async () => {
    api([]);
    renderRouter(routes, { initialUrl: '/' });
    expect(await screen.findByText('Nothing in the Ocean yet. Post a video')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Post a video' }));
    expect(await screen.findByText('New post')).toBeTruthy();
  });

  it('offers Try again when the Ocean cannot load', async () => {
    let fail = true;
    api(undefined, (req) => (req.path === '/api/v1/ocean' && fail ? apiError(503, 'SERVICE_UNAVAILABLE') : undefined));
    renderRouter(routes, { initialUrl: '/' });
    // Two retries first (App Flow §13).
    expect(await screen.findByText("Couldn't load The Ocean", {}, { timeout: 8000 })).toBeTruthy();
    fail = false;
    fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByText("Couldn't load The Ocean")).toBeNull());
    fireEvent(screen.getByTestId('ocean-root'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, ...PAGE } } });
    expect(await screen.findByTestId('ocean-video-v1')).toBeTruthy();
  }, 15_000);

  it('stops everything when you go back to Posts', async () => {
    await openOcean();
    fireEvent.press(screen.getByTestId('home-posts'));
    expect(await screen.findByText("It's quiet here, for now")).toBeTruthy();
    expect(useActiveVideo.getState().playing).toBeNull();
  });
});
