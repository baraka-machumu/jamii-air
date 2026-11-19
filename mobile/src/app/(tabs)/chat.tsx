// Chats (App Flow §16.7 step 1; BR-CH-05), in Baraza: "Chats" with a new-chat squircle, then the
// pills All · Unread · Requests (with the count of requests waiting). A row: the other person's
// avatar, name, the last message ("You: …", "Photo", "Message deleted") or "typing…", its time,
// the ticks on your own last message, and the unread count. A row opens the conversation. Requests
// are first messages from people you do not follow (BR-CH-04). The Orders filter arrives with
// Shops (K6c). Empty: "No chats yet. Message someone from their profile".
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { type ChatFilter, type ChatSummary, useChatCounts, useChats } from '@/api/chat';
import { errorMessage } from '@/api/errors';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { Ticks } from '@/components/chat/Ticks';
import { Icon } from '@/components/Icon';
import { Screen } from '@/components/Screen';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { TopTabs } from '@/components/TopTabs';
import { useIsTyping } from '@/chat/socket';
import { formatRelative } from '@/i18n/time';
import { useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';
import { maxFontScale, squircle, touchTarget } from '@/theme/tokens';
import { EmptyState } from '@/components/EmptyState';

export default function ChatTab() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, space } = useTheme();
  const [filter, setFilter] = useState<ChatFilter>('ALL');
  const chats = useChats(filter);
  const counts = useChatCounts().data;
  const items = chats.data?.pages.flatMap((page) => page.items) ?? [];
  const requests = counts?.requests ?? 0;
  const options: { value: ChatFilter; label: string }[] = [
    { value: 'ALL', label: t('chat.all') },
    { value: 'UNREAD', label: t('chat.unread') },
    { value: 'REQUESTS', label: requests > 0 ? t('chat.requestsCount', { count: requests }) : t('chat.requests') },
  ];

  let empty;
  if (chats.isPending) empty = <Spinner style={styles.center} />;
  else if (chats.isError) {
    empty = (
      <View style={[styles.center, { gap: space.sm }]}>
        <Text muted style={styles.textCenter}>{errorMessage(chats.error, t)}</Text>
        <Button kind="secondary" label={t('common.retry')} onPress={() => void chats.refetch()} />
      </View>
    );
  } else {
    empty = (
      filter === 'REQUESTS'
        ? <EmptyState doodle="people" title={t('chat.noRequests')} body={t('chat.noRequestsBody')} />
        : <EmptyState doodle="chat" title={t('chat.emptyTitle')} body={t('chat.emptyBody')}
          action={{ label: t('chat.new'), onPress: () => router.push('/chat/new') }} />
    );
  }

  return (
    <Screen padded={false}>
      <View style={[styles.header, { paddingHorizontal: space.md }]}>
        <Text variant="heading" accessibilityRole="header">{t('tabs.chat')}</Text>
        <Pressable onPress={() => router.push('/chat/new')} accessibilityRole="button" accessibilityLabel={t('chat.new')} testID="chat-new"
          style={[styles.tile, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Icon name="plus" size={20} color={colors.text} />
        </Pressable>
      </View>
      <View style={{ paddingHorizontal: space.md, paddingBottom: space.sm }}>
        <TopTabs label={t('chat.filters')} value={filter} onChange={setFilter} options={options} />
      </View>
      <FlatList
        testID="chat-list"
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <Row chat={item} onPress={() => router.push({ pathname: '/chat/[userId]', params: { userId: item.other.id } })} />}
        ListEmptyComponent={empty}
        onEndReached={() => { if (chats.hasNextPage && !chats.isFetchingNextPage) void chats.fetchNextPage(); }}
        ListFooterComponent={chats.isFetchingNextPage ? <ActivityIndicator color={colors.textMuted} style={{ padding: space.md }} /> : null}
        refreshControl={<RefreshControl refreshing={chats.isRefetching && !chats.isFetchingNextPage} onRefresh={() => void chats.refetch()}
          tintColor={colors.textMuted} colors={[colors.primary]} />}
        contentContainerStyle={{ paddingBottom: 120 }}
      />
    </Screen>
  );
}

function Row({ chat, onPress }: { chat: ChatSummary; onPress: () => void }) {
  const { t, i18n } = useTranslation();
  const { colors, space } = useTheme();
  const me = useSession((s) => s.user?.id);
  const typing = useIsTyping(chat.id);
  const last = chat.lastMessage;
  const mine = last?.senderId === me;
  const name = chat.other.displayName || chat.other.username;
  const unread = chat.unreadCount > 0;

  let preview = '';
  if (typing) preview = t('chat.typing');
  else if (last) {
    const what = last.deleted ? t('chat.deleted')
      : last.kind === 'PHOTO' ? (last.body ? `${t('chat.photo')}: ${last.body}` : t('chat.photo')) : last.kind === 'POST' ? t('chat.sharedPost') : last.body ?? '';
    preview = mine ? t('chat.youSaid', { text: what }) : what;
  }

  return (
    <Pressable onPress={onPress} accessibilityRole="button"
      accessibilityLabel={unread ? t('chat.rowUnread', { name, count: chat.unreadCount }) : name}
      style={({ pressed }) => [styles.row, { paddingHorizontal: space.md, opacity: pressed ? 0.8 : 1 }]}>
      <Avatar uri={chat.other.avatarUrl} name={name} size={52} />
      <View style={styles.fill}>
        <View style={styles.line}>
          <Text variant="bodyStrong" numberOfLines={1} style={styles.fill}>{name}</Text>
          {chat.lastMessageAt ? <Text variant="caption" muted>{formatRelative(chat.lastMessageAt, i18n.language)}</Text> : null}
        </View>
        <View style={styles.line}>
          {mine && last && !last.deleted ? <Ticks messageId={last.id} readUpTo={chat.theirReadUpTo} deliveredUpTo={chat.theirDeliveredUpTo} /> : null}
          <Text numberOfLines={1} style={styles.fill} color={typing ? colors.brand : unread ? colors.text : colors.textMuted}
            variant={unread ? 'bodyStrong' : 'body'}>{preview}</Text>
          {chat.muted ? <Icon name="muted" size={14} color={colors.textMuted} /> : null}
          {unread ? (
            <View style={[styles.badge, { backgroundColor: colors.brand }]}>
              <Text variant="chip" color={colors.onBrand} maxFontSizeMultiplier={maxFontScale.compact}>{chat.unreadCount}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { paddingVertical: 48, alignItems: 'center' },
  textCenter: { textAlign: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 64 },
  tile: { width: touchTarget, height: touchTarget, borderRadius: squircle(touchTarget), borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  badge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
});
