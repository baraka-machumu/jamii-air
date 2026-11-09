// Udaku (App Flow §16.6 step 1; BR-UD-03/06/07), in Baraza: "Udaku" with a Start-a-room squircle;
// Rooms to join — topic pills, then cards (photo, name, verified mark, members, Join), most members
// first, sideways; then Your rooms — the rooms you host or joined, latest post first, each with its
// latest post, its time, "Host", a muted bell and the unread count. A card or a row opens the room.
// Empty: "Join a room to see updates here".
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/errors';
import {
  type MyRoom, refreshRoomLists, ROOM_TOPICS, type RoomCard, type RoomTopic, setJoined, useMyRooms, useRoomsToJoin,
} from '@/api/rooms';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { Icon, type IconName } from '@/components/Icon';
import { Verified } from '@/components/rooms/Verified';
import { Screen } from '@/components/Screen';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { showToast } from '@/components/Toast';
import { TopTabs } from '@/components/TopTabs';
import { formatCount } from '@/i18n/format';
import { formatRelative } from '@/i18n/time';
import { useTheme } from '@/theme/ThemeProvider';
import { maxFontScale, squircle, touchTarget } from '@/theme/tokens';
import { EmptyState } from '@/components/EmptyState';

type TopicFilter = RoomTopic | 'ALL';

export default function UdakuTab() {
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, space } = useTheme();
  const [topic, setTopic] = useState<TopicFilter>('ALL');
  const mine = useMyRooms();
  const toJoin = useRoomsToJoin(topic === 'ALL' ? null : topic, '');
  const rooms = mine.data?.pages.flatMap((page) => page.items) ?? [];
  const cards = toJoin.data?.pages.flatMap((page) => page.items) ?? [];
  const open = (id: string) => router.push({ pathname: '/r/[id]', params: { id } });

  const topics: { value: TopicFilter; label: string }[] = [
    { value: 'ALL', label: t('rooms.allTopics') },
    ...ROOM_TOPICS.map((value) => ({ value, label: t(`rooms.topics.${value}`) })),
  ];

  const header = (
    <View style={{ gap: space.sm, paddingBottom: space.sm }}>
      <Text variant="bodyStrong" accessibilityRole="header" style={{ paddingHorizontal: space.md }}>{t('rooms.toJoin')}</Text>
      <View style={{ paddingHorizontal: space.md }}>
        <TopTabs label={t('rooms.topicsLabel')} value={topic} onChange={setTopic} options={topics} testPrefix="topic" />
      </View>
      {toJoin.isPending ? <ActivityIndicator color={colors.textMuted} style={{ padding: space.md }} /> : cards.length === 0 ? (
        <Text muted style={{ paddingHorizontal: space.md }}>{toJoin.isError ? errorMessage(toJoin.error, t) : t('rooms.noneToJoin')}</Text>
      ) : (
        <FlatList
          testID="rooms-to-join"
          horizontal
          data={cards}
          keyExtractor={(card) => card.id}
          renderItem={({ item }) => <JoinCard card={item} onOpen={() => open(item.id)}
            onJoin={() => void setJoined(queryClient, item.id, true).then(() => open(item.id)).catch((error: unknown) => showToast(errorMessage(error, t)))} />}
          onEndReached={() => { if (toJoin.hasNextPage && !toJoin.isFetchingNextPage) void toJoin.fetchNextPage(); }}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: space.md, gap: space.sm }}
        />
      )}
      <Text variant="bodyStrong" accessibilityRole="header" style={{ paddingHorizontal: space.md, paddingTop: space.sm }}>{t('rooms.yours')}</Text>
    </View>
  );

  let empty;
  if (mine.isPending) empty = <Spinner style={styles.center} />;
  else if (mine.isError) {
    empty = (
      <View style={[styles.center, { gap: space.sm }]}>
        <Text muted style={styles.textCenter}>{errorMessage(mine.error, t)}</Text>
        <Button kind="secondary" label={t('common.retry')} onPress={() => void mine.refetch()} />
      </View>
    );
  } else {
    empty = (
      <EmptyState doodle="rooms" tone="accent" title={t('rooms.emptyTitle')} body={t('rooms.emptyBody')} fill={false} />
    );
  }

  return (
    <Screen padded={false}>
      <View style={[styles.top, { paddingHorizontal: space.md }]}>
        <Text variant="heading" accessibilityRole="header">{t('tabs.udaku')}</Text>
        <Pressable onPress={() => router.push('/room/new')} accessibilityRole="button" accessibilityLabel={t('rooms.start')} testID="room-start"
          style={[styles.tile, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Icon name="plus" size={20} color={colors.text} />
        </Pressable>
      </View>
      <FlatList
        testID="my-rooms"
        data={rooms}
        keyExtractor={(room) => room.id}
        ListHeaderComponent={header}
        renderItem={({ item }) => <RoomRow room={item} onPress={() => open(item.id)} />}
        ListEmptyComponent={empty}
        onEndReached={() => { if (mine.hasNextPage && !mine.isFetchingNextPage) void mine.fetchNextPage(); }}
        refreshControl={<RefreshControl refreshing={mine.isRefetching && !mine.isFetchingNextPage}
          onRefresh={() => refreshRoomLists(queryClient)} tintColor={colors.textMuted} colors={[colors.primary]} />}
        contentContainerStyle={{ paddingBottom: 120 }}
      />
    </Screen>
  );
}

function JoinCard({ card, onOpen, onJoin }: { card: RoomCard; onOpen: () => void; onJoin: () => void }) {
  const { t, i18n } = useTranslation();
  const { colors, space } = useTheme();
  return (
    <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={t('rooms.cardLabel', { name: card.name, count: card.memberCount })}
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, padding: space.sm }]}>
      <Avatar uri={card.avatarUrl} name={card.name} size={56} />
      <View style={styles.nameLine}>
        <Text variant="bodyStrong" numberOfLines={1} style={styles.shrink}>{card.name}</Text>
        {card.isVerified ? <Verified size={14} /> : null}
      </View>
      <Text variant="caption" muted numberOfLines={1}>
        {t('rooms.members', { count: card.memberCount, formatted: formatCount(card.memberCount, i18n.language) })}
      </Text>
      <Button kind="soft" label={t('rooms.join')} onPress={onJoin} style={styles.join} />
    </Pressable>
  );
}

function RoomRow({ room, onPress }: { room: MyRoom; onPress: () => void }) {
  const { t, i18n } = useTranslation();
  const { colors, space } = useTheme();
  const unread = room.unreadCount > 0;
  // A photo, video or poll is said with its icon in front, never an emoji in the text.
  const kindIcon: IconName | null = room.closed ? null
    : room.lastPostKind === 'PHOTO' && !room.lastPostPreview ? 'camera'
      : room.lastPostKind === 'VIDEO' && !room.lastPostPreview ? 'video'
        : room.lastPostKind === 'POLL' ? 'poll' : null;
  const preview = room.closed ? t('rooms.closedShort')
    : room.lastPostKind === 'PHOTO' && !room.lastPostPreview ? t('rooms.photo')
      : room.lastPostKind === 'VIDEO' && !room.lastPostPreview ? t('rooms.video')
        : room.lastPostPreview ?? (room.lastPostKind === 'POLL' ? '' : t('rooms.noPostsYet'));
  return (
    <Pressable onPress={onPress} accessibilityRole="button"
      accessibilityLabel={unread ? t('rooms.rowUnread', { name: room.name, count: room.unreadCount }) : room.name}
      style={({ pressed }) => [styles.row, { paddingHorizontal: space.md, opacity: pressed ? 0.8 : 1 }]}>
      <Avatar uri={room.avatarUrl} name={room.name} size={52} />
      <View style={styles.fill}>
        <View style={styles.line}>
          <View style={[styles.nameLine, styles.fill]}>
            <Text variant="bodyStrong" numberOfLines={1} style={styles.shrink}>{room.name}</Text>
            {room.isVerified ? <Verified size={14} /> : null}
            {room.isHost ? (
              <View style={[styles.hostChip, { backgroundColor: colors.accentSoft }]}>
                <Text variant="chip" color={colors.accent} maxFontSizeMultiplier={maxFontScale.compact}>{t('rooms.host')}</Text>
              </View>
            ) : null}
          </View>
          {room.lastPostAt ? <Text variant="caption" muted>{formatRelative(room.lastPostAt, i18n.language)}</Text> : null}
        </View>
        <View style={styles.line}>
          <View style={[styles.fill, styles.previewLine]}>
            {kindIcon ? <Icon name={kindIcon} size={16} color={unread ? colors.text : colors.textMuted} testID={`room-row-${kindIcon}`} /> : null}
            <Text testID="room-row-preview" numberOfLines={1} style={styles.shrink} color={unread ? colors.text : colors.textMuted}
              variant={unread ? 'bodyStrong' : 'body'}>
              {preview}
            </Text>
          </View>
          {room.muted ? <Icon name="muted" size={14} color={colors.textMuted} /> : null}
          {unread ? (
            <View style={[styles.badge, { backgroundColor: colors.accent }]}>
              <Text variant="chip" color="#FFFFFF" maxFontSizeMultiplier={maxFontScale.compact}>{room.unreadCount > 99 ? '99+' : room.unreadCount}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  center: { paddingVertical: 32, alignItems: 'center' },
  textCenter: { textAlign: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 64 },
  tile: { width: touchTarget, height: touchTarget, borderRadius: squircle(touchTarget), borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  card: { width: 156, borderRadius: 20, borderWidth: 1, gap: 4, alignItems: 'flex-start' },
  join: { alignSelf: 'stretch', marginTop: 6 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  previewLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  hostChip: { borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1 },
  badge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
});
