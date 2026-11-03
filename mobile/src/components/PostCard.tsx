// The post card in Baraza (App Flow §5; Design Brief §16.5): a white card with 24 px corners. Avatar,
// name and "@username · time" → profile · ⋯ · then the caption first, as somebody speaking (3
// lines, "more", hashtags tappable) · the media inset with 18 px corners (its aspect ratio reserved,
// blurhash until loaded; double-tap likes) · chips: like and comments with their counts, share, and
// save at the right (BR-FD-13). A single tap opens the post once the double-tap window has passed;
// on the post itself, it opens the photo full screen, where it can be zoomed (PhotoViewer).
// Memoised: the feed re-renders a card only when its post changes, and the like and save states
// come from per-post store entries (src/engagement/likes.ts, saves.ts).
//
// The media may be one photo, a carousel of up to ten (BR-CT-09) or a video (BR-CT-07); PostMedia
// handles all three. Double-tap-to-like is kept for photos only: on a video the second tap would
// fight the play button, and on a carousel a horizontal swipe must stay a swipe.
import { useRouter } from 'expo-router';
import { memo, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import type { Post } from '@/api/posts';
import { formatCount } from '@/i18n/format';
import { formatRelative } from '@/i18n/time';
import { useLikeState, useLikeToggle } from '@/engagement/likes';
import { useSavedState, useSaveToggle } from '@/engagement/saves';
import { sharePost } from '@/engagement/share';
import { useIsFollowing } from '@/people/follow';
import { usePostMenu } from '@/posting/usePostMenu';
import { useTheme } from '@/theme/ThemeProvider';
import { maxFontScale, touchTarget } from '@/theme/tokens';
import { useStoryRing } from '@/api/stories';
import { Caption } from './Caption';
import { Icon } from './Icon';
import { HeartBurst, type HeartBurstHandle, LikeButton } from './LikeHeart';
import { PhotoViewer } from './PhotoViewer';
import { PostMedia } from './PostMedia';
import { StoryAvatar } from './StoryRing';
import { Text } from './Text';

/** Two taps on the photo closer than this are a double-tap (like). */
export const DOUBLE_TAP_MS = 250;

/** The card's side margin; the media is the screen less this and the card's padding, both sides. */
export const CARD_MARGIN = 12;
const CARD_PAD = 14;

export { feedAspect } from './PostMedia';

function PostCardView({ post, onOpen, onDeleted, followsAuthor = true }: {
  post: Post;
  onOpen?: (post: Post) => void;
  onDeleted?: () => void;
  /** The feed only has people you follow; elsewhere the store or a fresh read decides (Unfollow in ⋯). */
  followsAuthor?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { colors, radius } = useTheme();
  const { width: screenWidth } = useWindowDimensions();
  const mediaWidth = screenWidth - 2 * (CARD_MARGIN + CARD_PAD);
  const openMenu = usePostMenu({ onDeleted });
  const [expanded, setExpanded] = useState(false);
  // Which photo is open full screen, as an index into `photos`.
  const [viewing, setViewing] = useState<number | null>(null);
  const following = useIsFollowing(post.author.id, followsAuthor);
  const like = useLikeState(post);
  const toggleLike = useLikeToggle();
  const saved = useSavedState(post);
  const toggleSave = useSaveToggle();
  const burst = useRef<HeartBurstHandle>(null);
  const lastTap = useRef(0);
  const singleTap = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(singleTap.current), []);
  const author = post.author;
  // A single photo or video takes the double-tap (a video's own ▶ and mute buttons sit above it).
  // A carousel does not: its pages are swiped, and the heart is the way to like.
  const doubleTapToLike = post.media.length === 1;
  const published = post.status === 'PUBLISHED';
  const toProfile = () => router.push({ pathname: '/u/[username]', params: { username: author.username } });
  const ring = useStoryRing(author.id);
  const toStory = () => router.push({ pathname: '/story/[userId]', params: { userId: author.id } });
  const toComments = () => router.push({ pathname: '/p/[id]/comments', params: { id: post.id } });
  const photos = post.media.filter((item) => item.kind === 'IMAGE' && item.url);
  // Only on the post itself (in the feed a tap opens the post), and only a photo: a video has its player.
  const enlarge = (index: number) => {
    const item = post.media[index];
    if (!onOpen && published && item && photos.includes(item)) setViewing(photos.indexOf(item));
  };

  const onPhotoPress = (index: number) => {
    const now = Date.now();
    if (published && now - lastTap.current < DOUBLE_TAP_MS) {
      clearTimeout(singleTap.current);
      lastTap.current = 0;
      toggleLike(post, true);
      burst.current?.play();
      return;
    }
    lastTap.current = now;
    singleTap.current = setTimeout(() => (onOpen ? onOpen(post) : enlarge(index)), DOUBLE_TAP_MS);
  };

  const chip = (icon: 'comment' | 'share' | 'bookmark', label: string, onPress: () => void, extra: { count?: number; selected?: boolean; testID?: string } = {}) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={4} testID={extra.testID}
      accessibilityState={extra.selected === undefined ? undefined : { selected: extra.selected }} style={styles.action}>
      <View style={[styles.chip, { backgroundColor: colors.surfaceMuted }]}>
        <Icon name={icon} size={19} color={colors.text} filled={extra.selected} />
        {extra.count ? <Text variant="chip" maxFontSizeMultiplier={maxFontScale.compact}>{formatCount(extra.count, i18n.language)}</Text> : null}
      </View>
    </Pressable>
  );

  return (
    <View accessibilityLabel={t('feed.postBy', { username: author.username })}
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, padding: CARD_PAD }]}>
      <View style={styles.header}>
        <Pressable onPress={toProfile} accessibilityRole="button" accessibilityLabel={author.username} style={styles.author}>
          <Pressable onPress={ring ? toStory : toProfile} accessibilityRole="button"
            accessibilityLabel={ring ? t('stories.tileSeen', { username: author.username }) : author.username}>
            <StoryAvatar uri={author.avatarUrl} name={author.displayName || author.username} size={ring ? 38 : 42} ring={ring} />
          </Pressable>
          <View style={styles.flex}>
            <Text variant="bodyStrong" numberOfLines={1} style={styles.name}>{author.displayName || author.username}</Text>
            <Text variant="caption" muted numberOfLines={1}>
              {author.displayName ? `@${author.username} · ` : ''}{formatRelative(post.createdAt, i18n.language)}
            </Text>
          </View>
        </Pressable>
        <Pressable onPress={() => openMenu(post, following)} accessibilityRole="button" accessibilityLabel={t('feed.moreOptions')}
          hitSlop={8} style={styles.more}>
          <Icon name="more" color={colors.textMuted} />
        </Pressable>
      </View>

      {/* The caption comes first, as somebody speaking; the media is what they are showing you. */}
      {post.caption ? (
        <Caption caption={post.caption} onUsernamePress={toProfile}
          numberOfLines={expanded ? undefined : 3} onPress={() => setExpanded(true)} />
      ) : null}

      <View style={[styles.media, { borderRadius: radius.media }]}>
        <PostMedia post={post} width={mediaWidth} disabled={!onOpen && !published}
          onPress={doubleTapToLike ? onPhotoPress : !published ? undefined : onOpen ? () => onOpen(post) : enlarge} />
        <HeartBurst ref={burst} />
      </View>
      {viewing !== null ? (
        <PhotoViewer photos={photos} start={viewing} label={t('feed.photoBy', { username: author.username })} onClose={() => setViewing(null)} />
      ) : null}

      {published && (
        <View style={styles.actions}>
          <LikeButton liked={like.liked} count={like.count} onPress={() => toggleLike(post)} testID={`like-${post.id}`} />
          {chip('comment', t('comments.title'), toComments, { count: post.commentCount })}
          {chip('share', t('share.share'), () => void sharePost(post, t))}
          <View style={styles.flex} />
          {chip('bookmark', t(saved ? 'saved.unsave' : 'saved.save'), () => toggleSave(post), { selected: saved, testID: `save-${post.id}` })}
        </View>
      )}
    </View>
  );
}

export const PostCard = memo(PostCardView, (a, b) => a.post === b.post && a.onOpen === b.onOpen && a.onDeleted === b.onDeleted && a.followsAuthor === b.followsAuthor);

/** First-load placeholder (App Flow §5: 3 skeleton cards). */
export function PostSkeleton() {
  const { colors, radius } = useTheme();
  const block = { backgroundColor: colors.surfaceMuted };
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, padding: CARD_PAD }]}>
      <View style={styles.header}>
        <View style={[block, styles.skeletonAvatar]} />
        <View style={[block, styles.skeletonLine, { width: 120 }]} />
      </View>
      <View style={[block, styles.skeletonLine, { width: '80%' }]} />
      <View style={[block, { width: '100%', aspectRatio: 1, borderRadius: radius.media }]} />
      <View style={[block, styles.skeletonLine, { width: '40%', height: 28, borderRadius: 14 }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  /** Baraza card (Design Brief §16.5): white, a hairline all round, 24 px corners, 12 px from the edges. */
  card: { marginHorizontal: CARD_MARGIN, marginBottom: 12, borderWidth: StyleSheet.hairlineWidth, borderRadius: 24, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  author: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: touchTarget },
  name: { fontSize: 16 },
  media: { overflow: 'hidden' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: -4, marginBottom: -6 },
  action: { minWidth: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center' },
  chip: { minWidth: 40, height: 40, borderRadius: 999, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  more: { width: touchTarget, height: touchTarget, alignItems: 'flex-end', justifyContent: 'center' },
  skeletonAvatar: { width: 42, height: 42, borderRadius: 14 },
  skeletonLine: { height: 12, borderRadius: 6 },
});
