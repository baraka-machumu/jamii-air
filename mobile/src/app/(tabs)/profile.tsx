// My profile (App Flow §8.3, §16.10) in Baraza (Design Brief §16.8): + (the Create menu) and ☰ (the
// profile menu: Saved, Settings) at the top right; photo, name, @username, bio, the counts; Edit
// profile and Share profile side by side. No cover (owner, 2026-11-12).
// The counts open the follower lists; below, the posts grid (with processing / failed posts).
// A private account with people waiting shows "Follow requests · n" under Edit profile (§8.5).
// An approved seller has their shop card under the buttons; it opens My shop (§16.9 step 3, K6a).
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/errors';
import { useMe } from '@/api/me';
import { useProfile } from '@/api/people';
import { useMySeller } from '@/api/sellers';
import { Button } from '@/components/Button';
import { openCreateMenu } from '@/components/CreateMenu';
import { openProfileMenu } from '@/components/ProfileMenu';
import { Icon } from '@/components/Icon';
import { ProfileHeader } from '@/components/ProfileHeader';
import { ProfilePosts } from '@/components/ProfilePosts';
import { Screen } from '@/components/Screen';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { useStoryRing } from '@/api/stories';
import { shareLink } from '@/engagement/share';
import { useTheme } from '@/theme/ThemeProvider';
import { squircle, touchTarget } from '@/theme/tokens';
import { EmptyState } from '@/components/EmptyState';

export default function MyProfile() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, space } = useTheme();
  const me = useMe();
  const ring = useStoryRing(me.data?.id);
  const shop = useMySeller().data?.shop;
  // The share link lives on the public profile, not on /me.
  const shareUrl = useProfile(me.data?.username ?? '').data?.shareUrl;

  // + and ☰ as the small tiles used elsewhere (Udaku's Start a room).
  const tile = [styles.icon, { backgroundColor: colors.surface, borderColor: colors.border }];
  const settings = (
    <View style={styles.actions}>
      <Pressable onPress={openCreateMenu} accessibilityRole="button" accessibilityLabel={t('tabs.create')} testID="profile-create"
        hitSlop={4} style={tile}>
        <Icon name="plus" size={22} color={colors.text} />
      </Pressable>
      <Pressable onPress={openProfileMenu} accessibilityRole="button" accessibilityLabel={t('profile.menu')} testID="profile-menu"
        hitSlop={4} style={tile}>
        <Icon name="menu" size={22} color={colors.text} />
      </Pressable>
    </View>
  );

  if (!me.data) {
    return (
      <Screen>
        <View style={styles.top}><View style={styles.flex} />{settings}</View>
        <View style={styles.center}>
          {me.isError ? (
            <>
              <Text muted style={styles.textCenter}>{errorMessage(me.error, t)}</Text>
              <Button kind="secondary" label={t('common.retry')} onPress={() => void me.refetch()} />
            </>
          ) : <Spinner />}
        </View>
      </Screen>
    );
  }

  const user = me.data;
  const list = (which: 'followers' | 'following') =>
    router.push({ pathname: '/u/[username]/[list]', params: { username: user.username, list: which } });

  return (
    <Screen padded={false}>
      <ProfilePosts username={user.username} postCount={user.postCount} refreshing={me.isRefetching}
        onRefresh={() => void me.refetch()}
        header={
          <>
            <ProfileHeader user={user} onFollowers={() => list('followers')} onFollowing={() => list('following')} actions={settings}
              ring={ring} onStory={() => router.push({ pathname: '/story/[userId]', params: { userId: user.id } })} />
            <View style={[styles.buttons, { marginTop: space.md }]}>
              <Button kind="secondary" label={t('profile.edit')} onPress={() => router.push('/edit-profile')} style={styles.tile} />
              <Button kind="soft" label={t('share.shareProfile')} disabled={!shareUrl} style={styles.tile}
                onPress={() => { if (shareUrl) void shareLink(t('share.profile', { username: user.username, url: shareUrl })); }} />
            </View>
            {user.followRequestCount > 0 ? (
              <Button kind="tertiary" label={t('privacy.followRequestsCount', { count: user.followRequestCount })}
                onPress={() => router.push('/follow-requests')} style={{ marginTop: space.xs, minHeight: 40 }} />
            ) : null}
            {shop ? (
              <Pressable onPress={() => router.push('/my-shop')} accessibilityRole="button"
                accessibilityLabel={`${t('sellers.myShop')}, ${shop.shopName}`} testID="profile-shop"
                style={({ pressed }) => [styles.shop, { marginTop: space.sm, backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.7 : 1 }]}>
                <View style={[styles.shopIcon, { backgroundColor: colors.primarySoft }]}>
                  <Icon name="bag" size={20} color={colors.primary} />
                </View>
                <View style={styles.flex}>
                  <Text variant="bodyStrong" numberOfLines={1}>{shop.shopName}</Text>
                  <Text variant="caption" muted numberOfLines={1}>{shop.suspended ? t('sellers.suspendedTitle') : t('sellers.myShop')}</Text>
                </View>
                <View style={styles.chevron}><Icon name="back" size={18} color={colors.textMuted} /></View>
              </Pressable>
            ) : null}
          </>
        }
        empty={
          <EmptyState doodle="feed" tone="primary" title={t('profile.noPostsTitle')} body={t('profile.noPostsBody')}
            action={{ label: t('feed.shareFirst'), onPress: () => router.push('/create') }} fill={false} />
        } />
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', minHeight: 52 },
  flex: { flex: 1 },
  actions: { flexDirection: 'row', gap: 8 },
  icon: { width: touchTarget, height: touchTarget, borderRadius: squircle(touchTarget), borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  buttons: { flexDirection: 'row', gap: 8 },
  tile: { flex: 1, minHeight: 44, paddingHorizontal: 8 },
  shop: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 16, padding: 10 },
  shopIcon: { width: 40, height: 40, borderRadius: squircle(40), alignItems: 'center', justifyContent: 'center' },
  chevron: { transform: [{ rotate: '180deg' }] },
  center: { flex: 1, justifyContent: 'center', gap: 16 },
  textCenter: { textAlign: 'center' },
});
