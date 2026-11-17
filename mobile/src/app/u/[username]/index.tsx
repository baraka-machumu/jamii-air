// User profile (App Flow §8.2; BR-PR-01, 04, 05): header, Follow / Following, counts that open the
// follower lists. Unknown, inactive or blocking-you accounts all show "This account isn't available".
// Below, the posts grid. ⋯ (a bottom sheet) → Report, Block or Unblock, Copy profile link, Share
// profile (§10). A blocked account shows "You blocked this account." with Unblock and no posts.
// The route is /u/:username, the same path as the share link (App Flow §12).
// A private account the user does not follow (§8.2a) shows its header, a lock and "This account is
// private" instead of the grid, its counts do not open the lists, and Follow becomes Requested.
// A seller's profile has their shop card under the buttons (§16.10, K6b); it opens their shop.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { track } from '@/analytics';
import { ApiError, errorMessage } from '@/api/errors';
import { useProfile } from '@/api/people';
import { useShop } from '@/api/shops';
import { useStoryRing, useUserStories } from '@/api/stories';
import { Button } from '@/components/Button';
import { FollowButton } from '@/components/FollowButton';
import { Header } from '@/components/Header';
import { Icon } from '@/components/Icon';
import { ProfileHeader } from '@/components/ProfileHeader';
import { ProfilePosts } from '@/components/ProfilePosts';
import { Screen } from '@/components/Screen';
import { type SheetAction, showActions } from '@/components/Sheet';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { copyLink, shareLink } from '@/engagement/share';
import { adjustedFollowerCount, useFollowStore } from '@/people/follow';
import { confirmBlock, useUnblock } from '@/safety/block';
import { openReport } from '@/safety/report';
import { useTheme } from '@/theme/ThemeProvider';
import { squircle, touchTarget } from '@/theme/tokens';
import { EmptyState } from '@/components/EmptyState';

export default function UserProfile() {
  const { username } = useLocalSearchParams<{ username: string }>();
  useEffect(() => { track('profile_view'); }, [username]);
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, space } = useTheme();
  const profile = useProfile(username);
  // Their live stories, for the ring on the photo (BR-ST-04): empty when you may not see them.
  const stories = useUserStories(profile.data?.id);
  const ring = useStoryRing(profile.data?.id, stories.data);
  const chosen = useFollowStore((s) => (profile.data ? s.chosen[profile.data.id] : undefined));
  const shop = useShop(profile.data && !profile.data.isBlockedByMe ? profile.data.id : undefined).data;
  const unblock = useUnblock();
  const [unblocking, setUnblocking] = useState(false);

  if (!profile.data) {
    const gone = profile.error instanceof ApiError && profile.error.status === 404;
    return (
      <Screen>
        <Header title={username} />
        <View style={styles.center}>
          {profile.isError ? (
            <>
              <Text muted style={styles.textCenter}>{gone ? t('people.unavailable') : errorMessage(profile.error, t)}</Text>
              {!gone && <Button kind="secondary" label={t('common.retry')} onPress={() => void profile.refetch()} />}
            </>
          ) : <Spinner />}
        </View>
      </Screen>
    );
  }

  const user = profile.data;
  const blocked = user.isBlockedByMe;
  const canSee = !blocked && user.canSeeContent;
  const doUnblock = async () => {
    setUnblocking(true);
    await unblock(user);
    setUnblocking(false);
  };
  const menu = () => {
    const links: SheetAction[] = [
      { label: t('share.copyProfileLink'), onPress: () => void copyLink(user.shareUrl, t) },
      { label: t('share.shareProfile'), onPress: () => {
        track('share_tapped', { from: 'profile' });
        void shareLink(t('share.profile', { username: user.username, url: user.shareUrl }));
      } },
    ];
    showActions(user.isMe ? links : [
      { label: t('safety.report'), destructive: true, onPress: () => openReport({ type: 'USER', id: user.id, user, blocked }) },
      blocked
        ? { label: t('safety.unblockUser', { username: user.username }), onPress: () => void doUnblock() }
        : { label: t('safety.blockUser', { username: user.username }), destructive: true, onPress: () => confirmBlock(user) },
      ...links,
    ], { cancel: t('common.cancel') });
  };
  const list = (which: 'followers' | 'following') =>
    router.push({ pathname: '/u/[username]/[list]', params: { username: user.username, list: which } });

  return (
    <Screen padded={false}>
      <View style={{ paddingHorizontal: space.md }}><Header title={user.username} right={
        <Pressable onPress={menu} accessibilityRole="button" accessibilityLabel={t('feed.moreOptions')} hitSlop={8} style={styles.more}>
          <Icon name="more" color={colors.text} />
        </Pressable>
      } /></View>
      <ProfilePosts username={user.username} postCount={canSee ? user.postCount : 0}
        refreshing={profile.isRefetching} onRefresh={() => void profile.refetch()}
        header={
          <>
            <ProfileHeader user={user} followerCount={adjustedFollowerCount(user.followerCount, user.isFollowing, chosen)}
              ring={ring} onStory={() => router.push({ pathname: '/story/[userId]', params: { userId: user.id } })}
              onFollowers={canSee ? () => list('followers') : undefined}
              onFollowing={canSee ? () => list('following') : undefined} />
            <View style={{ marginTop: space.md }}>
              {user.isMe ? (
                <Button kind="secondary" label={t('profile.edit')} onPress={() => router.push('/edit-profile')} style={styles.action} />
              ) : blocked ? (
                <View style={{ gap: space.xs }}>
                  <Text muted style={styles.textCenter}>{t('people.youBlocked')}</Text>
                  <Button kind="secondary" label={t('safety.unblock')} onPress={() => void doUnblock()} loading={unblocking} style={styles.action} />
                </View>
              ) : (
                <View style={styles.buttons}>
                  <View style={styles.flex}>
                    <FollowButton user={user} following={user.isFollowing} requested={user.followRequested} followsMe={user.followsMe} />
                  </View>
                  <Button kind="soft" label={t('chat.message')} testID="profile-message" style={[styles.action, styles.flex]}
                    onPress={() => router.push({ pathname: '/chat/[userId]', params: { userId: user.id } })} />
                </View>
              )}
              {!user.isMe && user.followsMe && !blocked && (
                <Text variant="caption" muted style={[styles.textCenter, { marginTop: space.xs }]}>{t('people.followsYou')}</Text>
              )}
              {shop && !blocked ? (
                <Pressable onPress={() => router.push({ pathname: '/shop/[sellerId]', params: { sellerId: shop.sellerId } })}
                  accessibilityRole="button" accessibilityLabel={t('shops.openShop', { shop: shop.shopName })} testID="profile-shop-card"
                  style={({ pressed }) => [styles.shop, { marginTop: space.sm, backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.7 : 1 }]}>
                  <View style={[styles.shopIcon, { backgroundColor: colors.primarySoft }]}>
                    <Icon name="bag" size={20} color={colors.primary} />
                  </View>
                  <View style={styles.flex}>
                    <Text variant="bodyStrong" numberOfLines={1}>{shop.shopName}</Text>
                    <Text variant="caption" muted numberOfLines={1}>{t('shops.productsOnSale', { count: shop.productsOnSale })}</Text>
                  </View>
                  <View style={styles.chevron}><Icon name="back" size={18} color={colors.textMuted} /></View>
                </Pressable>
              ) : null}
            </View>
          </>
        }
        empty={!blocked && !canSee ? <PrivateNotice /> : <EmptyState doodle="feed" title={t('profile.noPostsOther', { name: user.displayName || user.username })} fill={false} />} />
    </Screen>
  );
}

/** In place of a private account's grid (BR-PR-08). */
function PrivateNotice() {
  const { t } = useTranslation();
  const { colors, space } = useTheme();
  return (
    <View style={{ alignItems: 'center', gap: space.xs, paddingHorizontal: space.lg }} accessible
      accessibilityLabel={`${t('privacy.privateTitle')}. ${t('privacy.privateBody')}`}>
      <Icon name="lock" size={32} color={colors.textMuted} />
      <Text variant="bodyStrong">{t('privacy.privateTitle')}</Text>
      <Text muted style={styles.textCenter}>{t('privacy.privateBody')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', gap: 16, paddingBottom: 80 },
  textCenter: { textAlign: 'center' },
  action: { minHeight: 40 },
  buttons: { flexDirection: 'row', gap: 8 },
  flex: { flex: 1 },
  more: { width: touchTarget, height: touchTarget, alignItems: 'flex-end', justifyContent: 'center' },
  shop: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 16, padding: 10 },
  shopIcon: { width: 40, height: 40, borderRadius: squircle(40), alignItems: 'center', justifyContent: 'center' },
  chevron: { transform: [{ rotate: '180deg' }] },
});
