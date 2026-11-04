// Profile top in Baraza (App Flow §8.2–8.3; Design Brief §16.8): a purple cover edged with the
// kanga band, the squircle photo overlapping it, name and @username, bio, then posts · followers ·
// following as three small cards (the last two open the lists when allowed). `actions` sit on the
// cover's top right (My profile: + and ☰).
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { formatCount } from '@/i18n/format';
import { useTheme } from '@/theme/ThemeProvider';
import { squircle } from '@/theme/tokens';
import type { Ring } from '@/api/stories';
import { KangaBand } from './KangaBand';
import { Verified } from './rooms/Verified';
import { StoryAvatar } from './StoryRing';
import { Text } from './Text';

const COVER = 132;
const PHOTO = 88;
const RING = 4;

export function ProfileHeader({ user, followerCount, onFollowers, onFollowing, photo, actions, ring = null, onStory }: {
  user: { username: string; displayName: string | null; bio: string | null; isVerified?: boolean; avatarUrl: string | null; avatarLargeUrl: string | null; postCount: number; followerCount: number; followingCount: number };
  /** Shown instead of user.followerCount (an optimistic follow moves it). */
  followerCount?: number;
  onFollowers?: () => void;
  onFollowing?: () => void;
  /** A local photo shown until the uploaded one is ready. */
  photo?: string | null;
  actions?: ReactNode;
  /** A story ring on the photo (BR-ST-04); with onStory, a tap on the photo opens the stories. */
  ring?: Ring;
  onStory?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors, space } = useTheme();

  const count = (value: number, label: string, onPress?: () => void) => (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${value} ${label}`}
      style={[styles.count, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text variant="title">{formatCount(value, i18n.language)}</Text>
      <Text variant="caption" muted numberOfLines={1}>{label}</Text>
    </Pressable>
  );

  return (
    <View>
      <View style={[styles.cover, { marginHorizontal: -space.md, backgroundColor: colors.brand }]}>
        <Svg width="100%" height={COVER} style={StyleSheet.absoluteFill} accessible={false}>
          <Circle cx="86%" cy={24} r={78} fill="rgba(255,255,255,0.08)" />
          <Circle cx="8%" cy={COVER} r={58} fill="rgba(0,0,0,0.10)" />
        </Svg>
        {actions ? <View style={[styles.actions, { right: space.sm }]}>{actions}</View> : null}
        <View style={styles.band}><KangaBand diamond={colors.primary} dot={colors.bg} /></View>
      </View>

      <View style={[styles.photo, { backgroundColor: colors.bg, borderRadius: squircle(PHOTO + 2 * RING) }]}>
        <Pressable onPress={onStory} disabled={!onStory || !ring} accessibilityRole={onStory && ring ? 'button' : undefined}
          accessibilityLabel={onStory && ring ? t('stories.tileSeen', { username: user.username }) : undefined}>
          <StoryAvatar uri={photo ?? user.avatarLargeUrl ?? user.avatarUrl} name={user.displayName || user.username}
            size={ring ? PHOTO - 10 : PHOTO} ring={ring} />
        </Pressable>
      </View>

      <View style={{ marginTop: space.xs, gap: 2 }}>
        <View style={styles.nameLine}>
          <Text variant="heading" numberOfLines={2} style={styles.shrink}>{user.displayName || user.username}</Text>
          {user.isVerified ? <Verified size={20} /> : null}
        </View>
        {user.displayName ? <Text muted>@{user.username}</Text> : null}
      </View>
      {user.bio ? <Text style={{ marginTop: space.xs }}>{user.bio}</Text> : null}

      <View style={[styles.counts, { marginTop: space.sm }]}>
        {count(user.postCount, t('profile.posts'))}
        {count(followerCount ?? user.followerCount, t('profile.followers'), onFollowers)}
        {count(user.followingCount, t('profile.following'), onFollowing)}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  shrink: { flexShrink: 1 },
  cover: { height: COVER, overflow: 'hidden' },
  actions: { position: 'absolute', top: 10, flexDirection: 'row', gap: 8 },
  band: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  photo: { alignSelf: 'flex-start', marginTop: -(PHOTO / 2), padding: RING },
  counts: { flexDirection: 'row', gap: 8 },
  count: { flex: 1, minHeight: 56, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingVertical: 8, justifyContent: 'center' },
});
