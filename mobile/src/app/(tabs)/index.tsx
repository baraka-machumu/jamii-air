// Home (App Flow §16.1) in Baraza (Design Brief §16.5): a small KIDILI over a greeting for the time of
// day ("Habari za jioni, Amina"), Search and the bell (Activity, with a dot while anything is
// unread) as squircle tiles, then the section pills Posts · Stories · The Ocean · Shops. Posts, Stories
// (§16.3, src/components/StoriesTab.tsx) and The Ocean are built; Shops says "Coming soon" until K6. The Ocean (§16.4) takes the
// whole screen: no wordmark, the tabs in white over the video with Search beside them, a light
// status bar, and a dark bottom bar (src/components/TabBar.tsx). Tapping Home again or Android Back
// returns to Posts, and so does leaving the app (src/stores/home.ts).
//
// Posts is the home feed (App Flow §5; BR-FD-01, 02, 07): you and the people you follow, newest first.
// FlashList; each photo's space is reserved from its size (no jumps), blurhash until it loads.
// More loads near the end; pull to refresh; tapping Home again scrolls to the top. States: 3
// skeleton cards, empty (Find people / Share your first photo), error (Try again), and on a failed
// refresh the cached feed stays with a "Couldn't refresh" toast. Your post being shared sits on top,
// and when it goes up the feed returns to the top so the new photo is the one you are looking at.
import { FlashList, type FlashListRef, type ViewToken } from '@shopify/flash-list';
import { useFocusEffect, useIsFocused, useRouter, useScrollToTop } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { BackHandler, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorMessage } from '@/api/errors';
import { useMe } from '@/api/me';
import { useUnreadCount } from '@/api/notifications';
import { type Post, useFeed } from '@/api/posts';
import { useStoryTray } from '@/api/stories';
import { Button } from '@/components/Button';
import { ComingSoon } from '@/components/ComingSoon';
import { DayMark, type DoodleName } from '@/components/Doodle';
import { EmptyState } from '@/components/EmptyState';
import { Icon, type IconName } from '@/components/Icon';
import { LogoMark, Wordmark } from '@/components/Logo';
import { OceanFeed } from '@/components/OceanFeed';
import { PostCard, PostSkeleton } from '@/components/PostCard';
import { PostingCard } from '@/components/PostingCard';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { StoriesTab } from '@/components/StoriesTab';
import { showToast } from '@/components/Toast';
import { TopTabs } from '@/components/TopTabs';
import { useActiveVideo } from '@/media/activeVideo';
import { usePublished } from '@/posting/published';
import { type HomeSection, useHomeSection } from '@/stores/home';
import { useTheme } from '@/theme/ThemeProvider';
import { maxFontScale, overlay, squircle, touchTarget } from '@/theme/tokens';

const SOON: Record<Exclude<HomeSection, 'posts' | 'stories' | 'ocean'>, DoodleName> = { shops: 'shop' };

const SECTIONS: HomeSection[] = ['posts', 'stories', 'ocean', 'shops'];

export default function HomeTab() {
  const { t } = useTranslation();
  const { space } = useTheme();
  const section = useHomeSection((s) => s.section);
  const setSection = useHomeSection((s) => s.setSection);
  const options = SECTIONS.map((value) => ({ value, label: t(`home.${value}`) }));

  // Android Back from The Ocean, Stories or Shops goes to Posts first instead of leaving the app.
  useFocusEffect(useCallback(() => {
    if (section === 'posts') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setSection('posts');
      return true;
    });
    return () => sub.remove();
  }, [section, setSection]));

  if (section === 'ocean') {
    return (
      <View style={[styles.fill, { backgroundColor: overlay.ocean }]}>
        <OceanStatusBar />
        <OceanFeed header={<OceanHeader options={options} onChange={setSection} />} />
      </View>
    );
  }

  return (
    <Screen padded={false}>
      <HomeHeader />
      <View style={{ paddingHorizontal: space.md, paddingBottom: space.sm }}>
        <TopTabs label={t('home.sections')} value={section} onChange={setSection} options={options} />
      </View>
      {section === 'posts' ? <PostsFeed /> : section === 'stories' ? <StoriesTab /> : <ComingSoon doodle={SOON[section]} body={t(`soon.${section}`)} />}
    </Screen>
  );
}

/** Light icons over the dark Ocean, only while Home is the screen in front. */
function OceanStatusBar() {
  return useIsFocused() ? <StatusBar style="light" /> : null;
}

function OceanHeader({ options, onChange }: { options: { value: HomeSection; label: string }[]; onChange: (s: HomeSection) => void }) {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.oceanHeader, { paddingTop: insets.top }]} pointerEvents="box-none">
      <View style={styles.fill}>
        <TopTabs label={t('home.sections')} value="ocean" onChange={onChange} options={options} onMedia />
      </View>
      <Pressable onPress={() => router.push('/search')} accessibilityRole="button" accessibilityLabel={t('tabs.search')}
        hitSlop={4} testID="home-search" style={styles.headerButton}>
        <View style={[styles.tile, { backgroundColor: overlay.glass }]}>
          <Icon name="search" size={20} color={overlay.onScrim} />
        </View>
      </Pressable>
    </View>
  );
}

/** "Good evening, Amina" by the phone's clock: morning until 12, afternoon until 17. */
export function greetingKey(hour: number): 'home.greetMorning' | 'home.greetAfternoon' | 'home.greetEvening' {
  if (hour < 12) return 'home.greetMorning';
  if (hour < 17) return 'home.greetAfternoon';
  return 'home.greetEvening';
}

/**
 * What to call you: the first word of your name, or else your username without its dots, underscores
 * and digits, capitalised ("amina_ui" → "Amina"), the way a friend would say it.
 */
export function callName(displayName: string | null | undefined, username: string | null | undefined): string {
  const first = (displayName ?? '').trim().split(/\s+/)[0];
  if (first) return first;
  const part = (username ?? '').split(/[._\d]+/).find(Boolean) ?? '';
  return part.charAt(0).toUpperCase() + part.slice(1);
}

function HomeHeader() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, space } = useTheme();
  const unread = useUnreadCount(true).data ?? 0;
  const me = useMe().data;
  const name = callName(me?.displayName, me?.username);
  const key = greetingKey(new Date().getHours());
  const button = (icon: IconName, label: string, onPress: () => void, dot = false) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={4}
      testID={`home-${icon}`} style={styles.headerButton}>
      <View style={[styles.tile, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 }]}>
        <Icon name={icon} size={20} color={colors.text} />
      </View>
      {dot && <View testID="bell-dot" style={[styles.dot, { backgroundColor: colors.brand, borderColor: colors.surface }]} />}
    </Pressable>
  );
  // Two lines, so the name is never cut short: "Good morning" and a drawn sun small, then "Amina" large.
  return (
    <View style={[styles.header, { paddingLeft: space.md, paddingRight: space.sm }]}>
      {name ? (
        <View style={styles.greeting} accessible accessibilityRole="header" accessibilityLabel={t(key, { name })}>
          <View style={styles.greetLine}>
            <LogoMark size={18} bubble={colors.brand} ink={colors.onBrand} />
            <Text variant="chip" muted numberOfLines={1} maxFontSizeMultiplier={maxFontScale.compact}>{t(`${key}Alone`)}</Text>
            <DayMark evening={key === 'home.greetEvening'} color={colors.primary} />
          </View>
          <Text variant="heading" numberOfLines={1} maxFontSizeMultiplier={maxFontScale.compact}>{name}</Text>
        </View>
      ) : (
        <View style={styles.greeting}>
          <Wordmark size={13} color={colors.brand} ink={colors.onBrand} />
          <Text variant="heading" numberOfLines={1} maxFontSizeMultiplier={maxFontScale.compact}>{t(`${key}Alone`)}</Text>
        </View>
      )}
      <View style={styles.headerActions}>
        {button('search', t('tabs.search'), () => router.push('/search'))}
        {button('bell', unread > 0 ? t('home.notificationsUnread', { count: unread }) : t('home.notifications'),
          () => router.push('/activity'), unread > 0)}
      </View>
    </View>
  );
}

function PostsFeed() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, space } = useTheme();
  const feed = useFeed();
  // The tray, once: it is what puts a ring on the avatars of people with a story (BR-ST-04).
  useStoryTray();
  const list = useRef<FlashListRef<Post>>(null);
  useScrollToTop(list);

  const posts = feed.data?.pages.flatMap((page) => page.items) ?? [];
  const open = useCallback((post: Post) => router.push({ pathname: '/p/[id]', params: { id: post.id } }), [router]);

  // A post finishes in the background, so by then the feed is wherever it was left and the new
  // photo is off-screen above. Go back to the top once, then forget it happened.
  const published = usePublished((s) => s.postId);
  useEffect(() => {
    if (!published) return;
    list.current?.scrollToOffset({ offset: 0, animated: true });
    usePublished.getState().clear();
  }, [published]);

  // A failed refresh keeps what is on screen and says so.
  const refreshFailed = feed.isRefetchError && posts.length > 0;
  useEffect(() => {
    if (refreshFailed) showToast(t('feed.refreshFailed'));
  }, [refreshFailed, t]);

  const header = <View style={{ paddingHorizontal: space.md, paddingBottom: space.sm }}><PostingCard /></View>;

  let body;
  if (feed.isPending) {
    body = <View>{header}<PostSkeleton /><PostSkeleton /><PostSkeleton /></View>;
  } else if (feed.isError && posts.length === 0) {
    body = (
      <View style={styles.fill}>
        {header}
        <View style={[styles.center, { padding: space.md }]}>
          <Text variant="bodyStrong">{t('feed.loadFailed')}</Text>
          <Text muted style={styles.textCenter}>{errorMessage(feed.error, t)}</Text>
          <Button kind="secondary" label={t('common.retry')} onPress={() => void feed.refetch()} />
        </View>
      </View>
    );
  } else {
    body = (
      <FlashList
        ref={list}
        data={posts}
        keyExtractor={(post) => post.id}
        renderItem={({ item }) => <PostCard post={item} onOpen={open} />}
        onViewableItemsChanged={stopVideosScrolledAway}
        viewabilityConfig={VIEWABILITY}
        ItemSeparatorComponent={Separator}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <EmptyState doodle="feed" tone="primary" title={t('feed.emptyTitle')} body={t('feed.emptyBody')}
            action={{ label: t('feed.findPeople'), onPress: () => router.push('/search') }}
            secondary={{ label: t('feed.shareFirst'), onPress: () => router.push('/create') }} />
        }
        ListFooterComponent={posts.length === 0 ? null : feed.isFetchingNextPage ? <PostSkeleton /> : !feed.hasNextPage ? (
          <Text muted style={[styles.textCenter, { padding: space.lg }]}>{t('feed.caughtUp')}</Text>
        ) : null}
        onEndReached={() => { if (feed.hasNextPage && !feed.isFetchingNextPage && !feed.isError) void feed.fetchNextPage(); }}
        onEndReachedThreshold={2}
        refreshControl={<RefreshControl refreshing={feed.isRefetching && !feed.isFetchingNextPage} onRefresh={() => void feed.refetch()}
          tintColor={colors.textMuted} colors={[colors.primary]} />}
      />
    );
  }

  return body;
}

// A video stops once less than this much of its post is on screen: scrolled past, not just nudged.
// A share of the card, not of the screen, so a card taller than the screen still counts.
const VIEWABILITY = { itemVisiblePercentThreshold: 30 };

function stopVideosScrolledAway({ viewableItems }: { viewableItems: ViewToken<Post>[] }) {
  useActiveVideo.getState().keepOnly(new Set(viewableItems.flatMap((token) => (token.item ? [token.item.id] : []))));
}

function Separator() {
  return <View style={{ height: 10 }} />;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 64, paddingTop: 6, gap: 8 },
  greeting: { flex: 1, gap: 2 },
  greetLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tile: { width: touchTarget, height: touchTarget, borderRadius: squircle(touchTarget), alignItems: 'center', justifyContent: 'center' },
  oceanHeader: { flexDirection: 'row', alignItems: 'center', paddingLeft: 8, paddingRight: 4 },
  headerActions: { flexDirection: 'row', gap: 8 },
  headerButton: { width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: 9, right: 9, width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'stretch', gap: 12 },
  textCenter: { textAlign: 'center' },
});
