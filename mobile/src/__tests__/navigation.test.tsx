// Kidili navigation (Plan K1.3, App Flow §16.1, §16.5; BR-BN-02…04): the bottom bar Home · Udaku ·
// + · Chat · Profile, the Create menu behind the +, Home's top tabs, and Search and the bell in
// Home's header.
import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { Share } from 'react-native';
import { tokenStore } from '@/auth/tokenStore';
import { useHomeSection } from '@/stores/home';
import { useSession } from '@/stores/session';
import { useSettings } from '@/stores/settings';
import { emptyPage, json, me, stubApi } from '@/test/api';
import { routes } from '@/test/routes';
import { callName, greetingKey } from '@/app/(tabs)/index';

jest.mock('@expo-google-fonts/nunito', () => ({ useFonts: () => [true], Nunito_800ExtraBold: 1 }));
jest.mock('@/auth/tokenStore', () => jest.requireActual('@/test/memoryTokenStore'));

beforeEach(async () => {
  stubApi((req) => {
    if (req.path === '/api/v1/me') return json(200, me);
    if (req.path === '/api/v1/notifications/unread-count') return json(200, { count: 0 });
    if (req.path === '/api/v1/users/amina') return json(200, { ...me, shareUrl: 'https://jamii.test/u/amina' });
    return req.method === 'GET' ? json(200, emptyPage) : json(204);
  });
  await tokenStore.set('refresh-0-xxxxxxxxxxxxxxxx');
  useSession.setState({ status: 'signedIn', accessToken: 'access-0', user: { id: 'u1', username: 'amina' }, onboarding: false });
  useSettings.setState({ language: 'en', theme: 'system' });
  useHomeSection.setState({ section: 'posts' });
});

describe('bottom bar (BR-BN-02)', () => {
  it('is Home · Udaku · + · Chat · Profile, named, the open one labelled, and no Search or Activity tab', async () => {
    renderRouter(routes, { initialUrl: '/' });
    await screen.findByText("It's quiet here, for now");
    for (const [id, label] of [['index', 'Home'], ['udaku', 'Udaku'], ['chat', 'Chat'], ['profile', 'Profile']] as const) {
      expect(screen.getByTestId(`tab-${id}`).props.accessibilityLabel).toBe(label);
    }
    // Baraza's dock: only the open tab shows its name (Design Brief §16.4).
    expect(within(screen.getByTestId('tab-index')).getByText('Home')).toBeTruthy();
    expect(within(screen.getByTestId('tab-udaku')).queryByText('Udaku')).toBeNull();
    expect(screen.getByTestId('tab-create')).toBeTruthy();
    expect(screen.queryByTestId('tab-search')).toBeNull();
    expect(screen.queryByTestId('tab-activity')).toBeNull();
  });

  it('opens Udaku and Chat', async () => {
    renderRouter(routes, { initialUrl: '/' });
    await screen.findByText("It's quiet here, for now");
    fireEvent.press(screen.getByTestId('tab-udaku'));
    expect(await screen.findByText("You haven't joined a room yet")).toBeTruthy();
    fireEvent.press(screen.getByTestId('tab-chat'));
    expect(await screen.findByTestId('chat-list')).toBeTruthy();
  });
});

describe('Create menu (§16.5)', () => {
  it('opens from the +, with all five live: Post, Ocean video, Story, Udaku update and Sell a product', async () => {
    renderRouter(routes, { initialUrl: '/' });
    await screen.findByText("It's quiet here, for now");
    fireEvent.press(screen.getByTestId('tab-create'));

    const sheet = await screen.findByTestId('sheet');
    expect(within(sheet).getByText('Photos or a video for your Home feed')).toBeTruthy();
    expect(within(sheet).getByText('A short vertical video for The Ocean')).toBeTruthy();
    expect(screen.getByTestId('create-ocean').props.accessibilityState).toMatchObject({ disabled: false });
    expect(screen.getByTestId('create-story').props.accessibilityState).toMatchObject({ disabled: false });
    expect(screen.getByTestId('create-udaku').props.accessibilityState).toMatchObject({ disabled: false });
    expect(screen.getByTestId('create-sell').props.accessibilityState).toMatchObject({ disabled: false });
    expect(within(sheet).queryByText('Coming soon')).toBeNull();
  });

  it('Post opens New post', async () => {
    renderRouter(routes, { initialUrl: '/' });
    await screen.findByText("It's quiet here, for now");
    fireEvent.press(screen.getByTestId('tab-create'));
    fireEvent.press(await screen.findByTestId('create-post'));
    expect(await screen.findByText('New post')).toBeTruthy();
    expect(screen.queryByTestId('sheet')).toBeNull();
  });

  it('Ocean video opens New post for a video only (K2)', async () => {
    renderRouter(routes, { initialUrl: '/' });
    await screen.findByText("It's quiet here, for now");
    fireEvent.press(screen.getByTestId('tab-create'));
    fireEvent.press(await screen.findByTestId('create-ocean'));
    expect(await screen.findByText('Ocean video')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Choose a video' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Record a video' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Take photo' })).toBeNull();
  });
});

describe("Home's top tabs (BR-BN-03)", () => {
  it('opens on Posts; Stories and The Ocean are live; Shops says it is coming', async () => {
    renderRouter(routes, { initialUrl: '/' });
    expect(await screen.findByText("It's quiet here, for now")).toBeTruthy();
    expect(screen.getByTestId('home-posts').props.accessibilityState).toMatchObject({ selected: true });

    fireEvent.press(screen.getByTestId('home-stories'));
    expect(await screen.findByTestId('stories-tab')).toBeTruthy();
    fireEvent.press(screen.getByTestId('home-ocean'));
    expect(await screen.findByText('Nothing in the Ocean yet. Post a video')).toBeTruthy();
    fireEvent.press(screen.getByTestId('home-shops'));
    expect(await screen.findByText(/sellers Kidili has checked/)).toBeTruthy();
    expect(screen.queryByText("It's quiet here, for now")).toBeNull();

    fireEvent.press(screen.getByTestId('home-posts'));
    expect(await screen.findByText("It's quiet here, for now")).toBeTruthy();
  });

  it('keeps the chosen tab while the app is open', async () => {
    useHomeSection.setState({ section: 'shops' });
    renderRouter(routes, { initialUrl: '/' });
    expect(await screen.findByText(/sellers Kidili has checked/)).toBeTruthy();
  });
});

describe("Home's header (BR-BN-04)", () => {
  it('opens Search, and Back returns to Home', async () => {
    renderRouter(routes, { initialUrl: '/' });
    await screen.findByText("It's quiet here, for now");
    fireEvent.press(screen.getByLabelText('Search'));
    expect(await screen.findByPlaceholderText('Search people')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Back'));
    expect(await screen.findByText("It's quiet here, for now")).toBeTruthy();
  });

  it('shows no dot on the bell when nothing is unread', async () => {
    renderRouter(routes, { initialUrl: '/' });
    expect(await screen.findByLabelText('Notifications')).toBeTruthy();
    expect(screen.queryByTestId('bell-dot')).toBeNull();
  });
});

describe('My profile (§16.10)', () => {
  it('opens the Create menu from its header', async () => {
    renderRouter(routes, { initialUrl: '/profile' });
    fireEvent.press(await screen.findByTestId('profile-create'));
    expect(await screen.findByTestId('create-post')).toBeTruthy();
  });

  it('shares the profile link beside Edit profile', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });
    renderRouter(routes, { initialUrl: '/profile' });
    expect(await screen.findByText('Edit profile')).toBeTruthy();
    const button = await screen.findByRole('button', { name: 'Share profile' });
    await waitFor(() => expect(button.props.accessibilityState).toMatchObject({ disabled: false }));
    fireEvent.press(button);
    expect(share).toHaveBeenCalledWith({ message: 'amina on Kidili: https://jamii.test/u/amina' });
  });
});

describe("Home's greeting (Design Brief §16.14)", () => {
  it('says good morning until 12, good afternoon until 17, then good evening', () => {
    expect(greetingKey(9)).toBe('home.greetMorning');
    expect(greetingKey(14)).toBe('home.greetAfternoon');
    expect(greetingKey(20)).toBe('home.greetEvening');
  });

  it('calls you by the first word of your name, or by your username the way a friend would say it', () => {
    expect(callName('Amina Juma', 'amina_ui')).toBe('Amina');
    expect(callName(null, 'amina_ui')).toBe('Amina');
    expect(callName('', 'neema.k')).toBe('Neema');
    expect(callName(null, 'juma2026')).toBe('Juma');
    expect(callName(undefined, undefined)).toBe('');
  });
});
