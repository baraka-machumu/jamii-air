// Activity (App Flow §9; BR-NT-01…04), opened from the bell in Home's header (§16.1): likes, comments and follows, grouped New (unread when the
// tab opened) and Earlier. "amina liked your post" (+ photo), "baraka commented: 'nice!'" (+ photo),
// "neema started following you" (+ Follow back). Each visit reads the list again, and after 1 s
// marks everything read (the bell's dot clears); the grouping stays until the next visit or refresh.
// A row opens the post (like, comment) or the profile (follow); a post that is gone says so.
// A private account (§8.5) also gets "neema asked to follow you" (→ Follow requests), a
// "Follow requests · n" row above the list while anyone is waiting, and "accepted your follow
// request" when its own request goes through. A seller decision (K6a) reads "Your seller
// application was approved / wasn't approved", with a shop icon rather than a person, and opens
// Apply to sell (My shop once approved). An order or delivery (K6) reads "Order #1001 is on the
// way" and the like, with a box icon, and opens the order (an agent invitation opens Deliveries).
import { useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { Image } from 'expo-image';
import { type Href, useFocusEffect, useRouter } from 'expo-router';
import { memo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/errors';
import { useMe } from '@/api/me';
import {
  markAllRead, type Notification, notificationPath, ORDER_TYPES, PERSON_TYPES, SELLER_TYPES, useNotifications,
} from '@/api/notifications';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { FollowButton } from '@/components/FollowButton';
import { Header } from '@/components/Header';
import { Icon } from '@/components/Icon';
import { Screen } from '@/components/Screen';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { showToast } from '@/components/Toast';
import { formatRelative } from '@/i18n/time';
import { useTheme } from '@/theme/ThemeProvider';
import { EmptyState } from '@/components/EmptyState';

/** How long Activity is open before everything counts as read (App Flow §9). */
export const MARK_READ_AFTER_MS = 1_000;

type Row = { kind: 'header'; title: string } | { kind: 'item'; item: Notification };

export default function ActivityScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, space } = useTheme();
  const list = useNotifications();
  const me = useMe();
  const waiting = me.data?.followRequestCount ?? 0;

  useFocusEffect(useCallback(() => {
    void list.refetch();
    void me.refetch();
    const timer = setTimeout(() => { void markAllRead(queryClient).catch(() => undefined); }, MARK_READ_AFTER_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per visit
  }, [queryClient]));

  const open = useCallback((item: Notification) => {
    const path = notificationPath({ type: item.type, postId: item.postId, username: item.actor.username, orderId: item.orderId });
    const aboutPost = !PERSON_TYPES.has(item.type) && !SELLER_TYPES.has(item.type) && !ORDER_TYPES.has(item.type);
    if (aboutPost && !item.targetAvailable) { showToast(t('errors.POST_NOT_FOUND')); return; }
    if (path) router.push(path as Href);
  }, [router, t]);
  const openProfile = useCallback((username: string) => router.push({ pathname: '/u/[username]', params: { username } }), [router]);

  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  const unread = items.filter((n) => !n.read);
  const read = items.filter((n) => n.read);
  const rows: Row[] = [
    ...(unread.length ? [{ kind: 'header', title: t('activity.new') } as Row, ...unread.map((item): Row => ({ kind: 'item', item }))] : []),
    ...(read.length ? [{ kind: 'header', title: t('activity.earlier') } as Row, ...read.map((item): Row => ({ kind: 'item', item }))] : []),
  ];

  let body;
  if (list.isPending) {
    body = <Spinner style={styles.center} />;
  } else if (list.isError && items.length === 0) {
    body = (
      <View style={[styles.center, { padding: space.md }]}>
        <Text muted style={styles.textCenter}>{errorMessage(list.error, t)}</Text>
        <Button kind="secondary" label={t('common.retry')} onPress={() => void list.refetch()} />
      </View>
    );
  } else {
    body = (
      <FlatList
        data={rows}
        keyExtractor={(row) => (row.kind === 'header' ? `h-${row.title}` : row.item.id)}
        renderItem={({ item: row }) => (row.kind === 'header'
          ? <Text variant="bodyStrong" accessibilityRole="header" style={{ paddingHorizontal: space.md, paddingTop: space.md, paddingBottom: space.xs }}>{row.title}</Text>
          : <ActivityRow item={row.item} onOpen={open} onProfile={openProfile} />)}
        ListHeaderComponent={waiting > 0 ? (
          <Pressable onPress={() => router.push('/follow-requests')} accessibilityRole="button"
            accessibilityLabel={t('privacy.followRequestsCount', { count: waiting })}
            style={({ pressed }) => [styles.requests, { paddingHorizontal: space.md, borderBottomColor: colors.border, opacity: pressed ? 0.7 : 1 }]}>
            <Text variant="bodyStrong" style={styles.text}>{t('privacy.followRequests')}</Text>
            <Text muted>{waiting}</Text>
          </Pressable>
        ) : null}
        ListEmptyComponent={waiting > 0 ? null : 
          <EmptyState doodle="bell" tone="primary" title={t('activity.emptyTitle')} body={t('activity.emptyBody')} style={{ marginTop: space.xl }} />
        }
        onEndReached={() => { if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage(); }}
        onEndReachedThreshold={0.5}
        ListFooterComponent={list.isFetchingNextPage ? <ActivityIndicator style={{ padding: space.md }} color={colors.textMuted} /> : null}
        refreshControl={<RefreshControl refreshing={list.isRefetching && !list.isFetchingNextPage} onRefresh={() => void list.refetch()}
          tintColor={colors.textMuted} colors={[colors.primary]} />}
      />
    );
  }

  return (
    <Screen padded={false} edges={['top', 'bottom']}>
      <View style={{ paddingHorizontal: space.md }}><Header title={t('tabs.activity')} /></View>
      {body}
    </Screen>
  );
}

const ActivityRow = memo(function ActivityRow({ item, onOpen, onProfile }: {
  item: Notification;
  onOpen: (item: Notification) => void;
  onProfile: (username: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors, space, radius } = useTheme();
  const { actor } = item;
  const action = activityText(item, t);

  const thumb = { borderRadius: radius.sm, backgroundColor: colors.surfaceMuted };
  const time = formatRelative(item.createdAt, i18n.language);

  if (SELLER_TYPES.has(item.type) || ORDER_TYPES.has(item.type)) {
    const icon = ORDER_TYPES.has(item.type) ? (item.type === 'AGENT_INVITED' || item.type.startsWith('DELIVERY') ? 'truck' : 'box') : 'bag';
    return (
      <Pressable onPress={() => onOpen(item)} accessibilityRole="button" accessibilityLabel={`${action} ${time}`}
        style={({ pressed }) => [styles.row, { paddingHorizontal: space.md, opacity: pressed ? 0.7 : 1 }]}>
        <View style={[styles.sellerIcon, { backgroundColor: colors.primarySoft, borderRadius: radius.md }]}>
          <Icon name={icon} size={22} color={colors.primary} />
        </View>
        <Text style={styles.text}>{action} <Text variant="caption" muted>{time}</Text></Text>
      </Pressable>
    );
  }

  return (
    <View style={[styles.row, { paddingHorizontal: space.md }]}>
      <Pressable onPress={() => onProfile(actor.username)} accessibilityRole="button" accessibilityLabel={actor.username} hitSlop={4}>
        <Avatar uri={actor.avatarUrl} name={actor.displayName || actor.username} size={44} />
      </Pressable>
      <Pressable onPress={() => onOpen(item)} accessibilityRole="button" accessibilityLabel={`${actor.username} ${action} ${time}`}
        style={({ pressed }) => [styles.text, { opacity: pressed ? 0.7 : 1 }]}>
        <Text>
          <Text variant="bodyStrong">{actor.username}</Text> {action}{' '}
          <Text variant="caption" muted>{time}</Text>
        </Text>
      </Pressable>
      {item.type === 'FOLLOW' ? (
        actor.isFollowing ? null : <FollowButton user={actor} following={false} requested={actor.followRequested} followsMe compact />
      ) : PERSON_TYPES.has(item.type) ? null : (
        <Pressable onPress={() => onOpen(item)} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {item.postThumbUrl ? (
            <Image source={{ uri: item.postThumbUrl }} style={[styles.thumb, thumb]} contentFit="cover" accessibilityIgnoresInvertColors />
          ) : <View style={[styles.thumb, thumb]} />}
        </Pressable>
      )}
    </View>
  );
});

/** "liked your post.", "replied: …", "asked to follow you." — what the actor did; an order's whole line. */
export function activityText(item: Pick<Notification, 'type' | 'commentExcerpt'> & Partial<Pick<Notification, 'orderNumber' | 'shopName'>>,
  t: TFunction): string {
  if (ORDER_TYPES.has(item.type)) {
    return t(`activity.order.${item.type}`, { number: item.orderNumber ?? '', shop: item.shopName || t('activity.order.theShop') });
  }
  switch (item.type) {
    case 'LIKE': return t('activity.liked');
    case 'COMMENT': return t('activity.commented', { excerpt: item.commentExcerpt ?? '' });
    case 'REPLY': return t('activity.replied', { excerpt: item.commentExcerpt ?? '' });
    case 'FOLLOW_REQUEST': return t('activity.requested');
    case 'FOLLOW_ACCEPTED': return t('activity.accepted');
    case 'SELLER_APPROVED': return t('activity.sellerApproved');
    case 'SELLER_REJECTED': return t('activity.sellerRejected');
    default: return t('activity.followed');
  }
}

const styles = StyleSheet.create({
  requests: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
  center: { flex: 1, justifyContent: 'center', gap: 12 },
  textCenter: { textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, minHeight: 60 },
  text: { flex: 1 },
  thumb: { width: 44, height: 44 },
  sellerIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
