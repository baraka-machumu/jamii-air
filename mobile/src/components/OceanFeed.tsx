// The Ocean (App Flow §16.4; BR-OC-01…05; Design Brief §15.4): a vertical pager of videos, one
// full screen at a time, everyone's public videos and those of the people you follow, newest first.
//
// - The video on screen plays on arrival and loops; it pauses when swiped away, when Home loses
//   focus (a profile or a post opened over it) and when the app leaves the foreground. It
//   goes through the app-wide one-video rule (src/media/activeVideo.ts), so a feed video and an
//   Ocean video never play together, and backgrounding releases the player as it does in the feed.
// - A tap toggles the sound for the whole Ocean. Sound starts on: opening the Ocean is choosing to
//   watch, unlike scrolling past a video in the feed, which starts muted.
// - Preloading (BR-OC-05): only the next video ever gets a player, on any network, so mobile data
//   is never spent more than one video ahead. Further pages show their poster.
// - After 2 s of play a view is recorded, once per video per session (src/engagement/views.ts).
// - Baraza (Design Brief §16.6): the rail is one glass capsule — like, comment, save, share, ⋯
//   (Report, Copy link, Block…). Bottom left: a glass pill with the author and a terracotta Follow,
//   the caption with hashtags, and the views as a glass chip. Comments open as a sheet over the video, which
//   plays on above it (src/components/CommentsSheet.tsx).
// - States: loading → dark skeleton; nothing yet → "Post a video"; a video that fails → its poster
//   with "Couldn't play · Retry"; the list fails → Try again.
import { useQueryClient } from '@tanstack/react-query';
import { useEventListener } from 'expo';
import { Image } from 'expo-image';
import { useIsFocused, useRouter, useScrollToTop } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { memo, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AppState, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, Pressable, StyleSheet, View,
} from 'react-native';
import { errorMessage } from '@/api/errors';
import { type OceanPost, useOcean } from '@/api/posts';
import { useLikeState, useLikeToggle } from '@/engagement/likes';
import { useSavedState, useSaveToggle } from '@/engagement/saves';
import { sharePost } from '@/engagement/share';
import { recordView, VIEW_AFTER_MS } from '@/engagement/views';
import { formatCount } from '@/i18n/format';
import { useActiveVideo } from '@/media/activeVideo';
import { useFollowStatus, useFollowToggle } from '@/people/follow';
import { usePostMenu } from '@/posting/usePostMenu';
import { useTheme } from '@/theme/ThemeProvider';
import { maxFontScale, overlay, touchTarget } from '@/theme/tokens';
import { Avatar } from './Avatar';
import { Button } from './Button';
import { Caption } from './Caption';
import { openComments } from './CommentsSheet';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

/** The Ocean's one page in activeVideo.ts: there is only ever one Ocean on screen. */
const OCEAN = 'ocean';

/** What a page does with its video: play it, hold a paused player ready, or show the poster. */
type Mode = 'play' | 'preload' | 'idle';

/**
 * Whether the app is in front. Only 'background' counts as gone, as in the root layout's stopAll:
 * at launch Android may report no state yet, and iOS passes through 'inactive' for a pulled-down
 * notification shade, neither of which should stop the video.
 */
function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setActive(state !== 'background'));
    return () => sub.remove();
  }, []);
  return active;
}

export function OceanFeed({ header }: {
  /** The top tabs, drawn over the video. */
  header: ReactNode;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const ocean = useOcean();
  const list = useRef<FlashListRef<OceanPost>>(null);
  useScrollToTop(list);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [index, setIndex] = useState(0);
  const [muted, setMuted] = useState(false);
  const toggleSound = useCallback(() => setMuted((on) => !on), []);

  const posts = ocean.data?.pages.flatMap((page) => page.items) ?? [];
  // A post can leave the list under us (deleted, blocked): stay on a page that exists.
  const active = Math.max(0, Math.min(index, posts.length - 1));
  const current = posts[active];

  // The video on screen claims playback while Home is focused and the app is in front; anything
  // else (another screen, the background) gives it up, and coming back claims it again.
  const focused = useIsFocused();
  const appActive = useAppActive();
  const currentId = current?.id;
  useEffect(() => {
    if (!focused || !appActive || !currentId) return;
    useActiveVideo.getState().play({ key: OCEAN, postId: currentId });
    return () => useActiveVideo.getState().stop(OCEAN);
  }, [focused, appActive, currentId]);
  const playingId = useActiveVideo((s) => (s.playing?.key === OCEAN ? s.playing.postId : null));

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0 && (width !== size?.width || height !== size?.height)) setSize({ width, height });
  };

  // The page is known once the pager settles on it (a whole multiple of the page height).
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!size) return;
    const y = event.nativeEvent.contentOffset.y;
    const page = Math.round(y / size.height);
    if (Math.abs(y - page * size.height) < 1) setIndex(page);
  };

  const modeOf = (i: number, post: OceanPost): Mode => {
    if (playingId === null) return 'idle';
    if (i === active && playingId === post.id) return 'play';
    return i === active + 1 ? 'preload' : 'idle';
  };

  // Only the pager needs the measured page size; the other states lay themselves out.
  let body: ReactNode = null;
  if (ocean.isPending) {
    body = <OceanSkeleton />;
  } else if (ocean.isError && posts.length === 0) {
    body = (
      <Centered>
        <Text variant="bodyStrong" color={overlay.onScrim} style={styles.textCenter}>{t('ocean.loadFailed')}</Text>
        <Text color={overlay.onOceanMuted} style={styles.textCenter}>{errorMessage(ocean.error, t)}</Text>
        <Button kind="secondary" label={t('common.retry')} onPress={() => void ocean.refetch()} />
      </Centered>
    );
  } else if (posts.length === 0) {
    body = (
      <Centered>
        <Icon name="ocean" size={40} color={overlay.onScrim} />
        <Text variant="bodyStrong" color={overlay.onScrim} style={styles.textCenter}>{t('ocean.emptyTitle')}</Text>
        <Button label={t('ocean.postVideo')} onPress={() => router.push('/create')} />
      </Centered>
    );
  } else if (size) {
    body = (
      <FlashList
        testID="ocean"
        ref={list}
        data={posts}
        keyExtractor={(post) => post.id}
        extraData={`${active}:${playingId}:${muted}`}
        renderItem={({ item, index: i }) => (
          <OceanItem post={item} width={size.width} height={size.height} mode={modeOf(i, item)} muted={muted}
            onToggleSound={toggleSound} />
        )}
        pagingEnabled
        decelerationRate="fast"
        disableIntervalMomentum
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={onScroll}
        onEndReached={() => { if (ocean.hasNextPage && !ocean.isFetchingNextPage && !ocean.isError) void ocean.fetchNextPage(); }}
        onEndReachedThreshold={2}
      />
    );
  }

  return (
    <View style={styles.fill} onLayout={onLayout} testID="ocean-root">
      {body}
      <View style={styles.header} pointerEvents="box-none">{header}</View>
    </View>
  );
}

function Centered({ children }: { children: ReactNode }) {
  const { space } = useTheme();
  return <View style={[styles.center, { padding: space.lg, gap: space.sm }]}>{children}</View>;
}

/** One video, full screen, with its rail and caption. Memoised: paging changes two pages' mode. */
const OceanItem = memo(function OceanItem({ post, width, height, mode, muted, onToggleSound }: {
  post: OceanPost; width: number; height: number; mode: Mode; muted: boolean; onToggleSound: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { space } = useTheme();
  const router = useRouter();
  const media = post.media[0];
  // A new attempt mounts a new player, the only clean way to retry (as in the feed).
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const live = mode !== 'idle' && !!media?.url && !failed;
  const onFirstFrame = useCallback(() => setDrawn(true), []);
  const onReleased = useCallback(() => setDrawn(false), []);
  const onFailed = useCallback(() => setFailed(true), []);

  // Landscape videos are fitted whole; portrait ones fill the screen like the canvas.
  const fit = media?.width && media.height && media.width > media.height ? 'contain' : 'cover';
  const toProfile = () => router.push({ pathname: '/u/[username]', params: { username: post.author.username } });

  return (
    <View style={{ width, height, backgroundColor: overlay.ocean }} testID={`ocean-page-${post.id}`}>
      {live ? (
        <OceanPlayer key={attempt} postId={post.id} url={media!.url!} playing={mode === 'play'} muted={muted} fit={fit}
          onFirstFrame={onFirstFrame} onReleased={onReleased} onFailed={onFailed} />
      ) : null}
      {!(drawn && mode === 'play') && media?.posterUrl ? (
        <Image source={{ uri: media.posterUrl }} placeholder={media.blurhash ? { blurhash: media.blurhash } : undefined}
          recyclingKey={media.id} contentFit={fit} accessibilityIgnoresInvertColors style={StyleSheet.absoluteFill} />
      ) : null}
      <View style={[styles.scrim, styles.scrimTop]} pointerEvents="none" />
      <View style={[styles.scrim, styles.scrimBottom]} pointerEvents="none" />

      <Pressable onPress={onToggleSound} accessibilityRole="button" testID={`ocean-video-${post.id}`}
        accessibilityLabel={`${t('feed.videoBy', { username: post.author.username })}. ${muted ? t('feed.unmute') : t('feed.mute')}`}
        style={StyleSheet.absoluteFill} />

      {muted && mode === 'play' ? (
        <View style={[styles.mutedBadge, { backgroundColor: overlay.scrim }]} pointerEvents="none" testID="ocean-muted">
          <Icon name="muted" size={18} color={overlay.onScrim} />
        </View>
      ) : null}

      {failed ? (
        <View style={styles.failed}>
          <Text color={overlay.onScrim}>{t('ocean.couldNotPlay')}</Text>
          <Pressable onPress={() => { setFailed(false); setAttempt((n) => n + 1); }} accessibilityRole="button" hitSlop={8}
            style={[styles.retry, { backgroundColor: overlay.scrim }]}>
            <Text variant="bodyStrong" color={overlay.onScrim}>{t('common.retry')}</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={[styles.meta, { left: space.sm, bottom: space.lg }]} pointerEvents="box-none">
        <AuthorPill post={post} onProfile={toProfile} />
        {post.caption ? (
          <Caption caption={post.caption} onMedia numberOfLines={expanded ? undefined : 2} onPress={() => setExpanded((on) => !on)} />
        ) : null}
        <View style={[styles.viewsChip, { backgroundColor: overlay.glass }]}>
          <Icon name="ocean" size={14} color={overlay.onScrim} />
          <Text variant="caption" color={overlay.onScrim}>
            {t('ocean.views', { count: post.viewCount, formatted: formatCount(post.viewCount, i18n.language) })}
          </Text>
        </View>
      </View>

      <Rail post={post} />
    </View>
  );
}, (a, b) => a.post === b.post && a.mode === b.mode && a.muted === b.muted && a.width === b.width && a.height === b.height
  && a.onToggleSound === b.onToggleSound);

/**
 * The player, mounted only for the page on screen and the one after it, so at most two decoders
 * exist. A paused player still loads its first part, which is the preload.
 */
function OceanPlayer({ postId, url, playing, muted, fit, onFirstFrame, onReleased, onFailed }: {
  postId: string; url: string; playing: boolean; muted: boolean; fit: 'cover' | 'contain';
  onFirstFrame: () => void;
  /** The player is gone: the page shows its poster again rather than a stale black frame. */
  onReleased: () => void;
  onFailed: () => void;
}) {
  const queryClient = useQueryClient();
  const [progress, setProgress] = useState(0);
  const player = useVideoPlayer(url, (instance) => {
    instance.loop = true;
    instance.muted = muted;
    instance.timeUpdateEventInterval = 0.25;
  });

  useEventListener(player, 'statusChange', ({ status }) => { if (status === 'error') onFailed(); });
  // onReleased is stable (useCallback in the page), so this runs on unmount only.
  useEffect(() => () => onReleased(), [onReleased]);
  useEventListener(player, 'timeUpdate', ({ currentTime }) => {
    if (player.duration > 0) setProgress(Math.min(1, currentTime / player.duration));
  });

  // expo-video's player is an imperative handle whose properties ARE its API (see PostMedia.tsx).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/immutability
    player.muted = muted;
  }, [player, muted]);

  useEffect(() => {
    if (playing) player.play(); else player.pause();
  }, [player, playing]);

  // 2 s of actual playback is a view: buffering does not count, and pausing restarts the wait.
  useEffect(() => {
    if (!playing) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const start = () => { timer = setTimeout(() => void recordView(queryClient, postId), VIEW_AFTER_MS); };
    const sub = player.addListener('playingChange', ({ isPlaying }) => {
      clearTimeout(timer);
      if (isPlaying) start();
    });
    if (player.playing) start();
    return () => { sub.remove(); clearTimeout(timer); };
  }, [player, playing, postId, queryClient]);

  return (
    <>
      {/* TextureView on Android, as in the feed: a SurfaceView lags a page that is being swiped. */}
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit={fit} nativeControls={false}
        surfaceType="textureView" onFirstFrameRender={onFirstFrame} />
      <View style={styles.progressTrack} pointerEvents="none">
        <View testID="ocean-progress" style={[styles.progress, { width: `${progress * 100}%` }]} />
      </View>
    </>
  );
}

function Rail({ post }: { post: OceanPost }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const like = useLikeState(post);
  const toggleLike = useLikeToggle();
  const saved = useSavedState(post);
  const toggleSave = useSaveToggle();
  const follow = useFollowStatus(post.author.id, post.followingAuthor ? 'following' : 'none');
  const openMenu = usePostMenu();

  const button = (icon: IconName, label: string, onPress: () => void, count?: number, extra?: { filled?: boolean; color?: string; testID?: string; selected?: boolean }) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} testID={extra?.testID}
      accessibilityState={extra?.selected === undefined ? undefined : { selected: extra.selected }} style={styles.railButton}>
      <Icon name={icon} size={26} color={extra?.color ?? overlay.onScrim} filled={extra?.filled} />
      {count !== undefined && count > 0 ? (
        <Text variant="caption" color={overlay.onScrim} style={[styles.shadow, styles.railCount]}>{formatCount(count, i18n.language)}</Text>
      ) : null}
    </Pressable>
  );

  return (
    <View style={[styles.rail, { backgroundColor: overlay.glassDark }]} pointerEvents="box-none">
      {button('heart', like.liked ? t('feed.unlike') : t('feed.like'), () => toggleLike(post), like.count,
        { filled: like.liked, color: like.liked ? colors.like : undefined, selected: like.liked })}
      {button('comment', t('comments.title'), () => openComments(post.id), post.commentCount)}
      {button('bookmark', t(saved ? 'saved.unsave' : 'saved.save'), () => toggleSave(post), undefined,
        { filled: saved, selected: saved, testID: `save-${post.id}` })}
      {button('share', t('share.share'), () => void sharePost(post, t))}
      {button('more', t('feed.moreOptions'), () => openMenu(post, follow === 'following'))}
    </View>
  );
}

/** The author in a glass pill, with Follow when you do not follow them yet (not on your own). */
function AuthorPill({ post, onProfile }: { post: OceanPost; onProfile: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const toggleFollow = useFollowToggle(t);
  const follow = useFollowStatus(post.author.id, post.followingAuthor ? 'following' : 'none');
  const author = post.author;
  return (
    <View style={[styles.authorPill, { backgroundColor: overlay.glassDark }]}>
      <Pressable onPress={onProfile} accessibilityRole="button" accessibilityLabel={author.username} hitSlop={4} style={styles.authorHit}>
        <Avatar uri={author.avatarUrl} name={author.displayName || author.username} size={34} />
        <Text variant="bodyStrong" color={overlay.onScrim} numberOfLines={1} style={styles.authorName}>{author.username}</Text>
      </Pressable>
      {!post.isMine && follow === 'none' ? (
        <Pressable onPress={() => toggleFollow(author, 'none')} accessibilityRole="button" hitSlop={8}
          accessibilityLabel={t('people.followUser', { username: author.username })}
          style={[styles.followChip, { backgroundColor: colors.primary }]}>
          <Text variant="chip" color={colors.onPrimary} maxFontSizeMultiplier={maxFontScale.compact}>{t('people.follow')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function OceanSkeleton() {
  const block = { backgroundColor: 'rgba(255, 255, 255, 0.12)' };
  return (
    <View style={[styles.fill, { backgroundColor: overlay.ocean }]} accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants" testID="ocean-skeleton">
      <View style={styles.rail}>
        {[0, 1, 2, 3].map((n) => <View key={n} style={[block, styles.skeletonDot]} />)}
      </View>
      <View style={[styles.meta, { left: 16, bottom: 24 }]}>
        <View style={[block, styles.skeletonLine, { width: 120 }]} />
        <View style={[block, styles.skeletonLine, { width: 220 }]} />
      </View>
    </View>
  );
}

const shadow = { textShadowColor: 'rgba(0, 0, 0, 0.5)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 };

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { position: 'absolute', top: 0, left: 0, right: 0 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  textCenter: { textAlign: 'center' },
  shadow,
  scrim: { position: 'absolute', left: 0, right: 0, backgroundColor: 'rgba(0, 0, 0, 0.25)' },
  scrimTop: { top: 0, height: 120 },
  scrimBottom: { bottom: 0, height: 220 },
  mutedBadge: { position: 'absolute', top: '50%', alignSelf: 'center', width: 40, height: 40, borderRadius: 20, marginTop: -20,
    alignItems: 'center', justifyContent: 'center' },
  failed: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 12 },
  retry: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 16 },
  meta: { position: 'absolute', right: 84, gap: 8 },
  authorPill: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, padding: 5, paddingRight: 6, borderRadius: 999, maxWidth: '100%' },
  authorHit: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: touchTarget - 8, flexShrink: 1 },
  authorName: { flexShrink: 1, marginRight: 4 },
  followChip: { minHeight: 32, paddingHorizontal: 12, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  viewsChip: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 26, paddingHorizontal: 10, borderRadius: 999 },
  rail: { position: 'absolute', right: 10, bottom: 24, width: 60, alignItems: 'center', gap: 4, paddingVertical: 8, borderRadius: 30 },
  railButton: { minWidth: touchTarget + 4, minHeight: touchTarget + 4, alignItems: 'center', justifyContent: 'center', gap: 2 },
  railCount: { fontWeight: '600' },
  progressTrack: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, backgroundColor: 'rgba(255, 255, 255, 0.25)' },
  progress: { height: 3, backgroundColor: overlay.onScrim },
  skeletonDot: { width: 40, height: 40, borderRadius: 20 },
  skeletonLine: { height: 12, borderRadius: 6 },
});
