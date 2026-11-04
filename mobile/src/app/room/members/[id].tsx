// Members of your room (App Flow §16.6 step 5; BR-UD-10), the host's list: Members · Banned. A
// member's ⋯: Remove (they may join again) or Ban (removed, and the room is gone for them); a
// banned person's: Lift ban. You, the host, are on the list but not a target.
import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/errors';
import { type RoomMember, setMember, useRoomMembers } from '@/api/rooms';
import { Avatar } from '@/components/Avatar';
import { Header } from '@/components/Header';
import { Icon } from '@/components/Icon';
import { Verified } from '@/components/rooms/Verified';
import { Screen } from '@/components/Screen';
import { type SheetAction, showActions } from '@/components/Sheet';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { showToast } from '@/components/Toast';
import { TopTabs } from '@/components/TopTabs';
import { formatRelative } from '@/i18n/time';
import { useTheme } from '@/theme/ThemeProvider';
import { touchTarget } from '@/theme/tokens';

type Tab = 'members' | 'banned';

export default function RoomMembers() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const { colors, space } = useTheme();
  const [tab, setTab] = useState<Tab>('members');
  const list = useRoomMembers(id, tab === 'banned');
  const people = list.data?.pages.flatMap((page) => page.items) ?? [];

  const act = (member: RoomMember) => {
    const name = member.user.username;
    const run = (action: 'remove' | 'ban' | 'unban', done: string) => void setMember(queryClient, id, member.user.id, action)
      .then(() => showToast(done)).catch((error: unknown) => showToast(errorMessage(error, t)));
    const actions: SheetAction[] = tab === 'banned'
      ? [{ label: t('rooms.unban'), onPress: () => run('unban', t('rooms.unbanned', { username: name })) }]
      : [
        { label: t('rooms.remove'), destructive: true, onPress: () => run('remove', t('rooms.removed', { username: name })) },
        {
          label: t('rooms.ban'), destructive: true,
          onPress: () => Alert.alert(t('rooms.banTitle', { username: name }), t('rooms.banBody'), [
            { text: t('common.cancel'), style: 'cancel' },
            { text: t('rooms.ban'), style: 'destructive', onPress: () => run('ban', t('rooms.banned', { username: name })) },
          ]),
        },
      ];
    showActions(actions, { title: `@${name}`, cancel: t('common.cancel') });
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={t('rooms.membersTitle')} />
      <View style={{ paddingBottom: space.sm }}>
        <TopTabs label={t('rooms.membersTitle')} value={tab} onChange={setTab} testPrefix="members"
          options={[{ value: 'members', label: t('rooms.membersTab') }, { value: 'banned', label: t('rooms.bannedTab') }]} />
      </View>
      {list.isPending ? <Spinner style={styles.fill} /> : (
        <FlatList
          data={people}
          keyExtractor={(m) => m.user.id}
          renderItem={({ item }) => (
            <View style={styles.row}>
              <Avatar uri={item.user.avatarUrl} name={item.user.displayName || item.user.username} size={44} />
              <View style={styles.fill}>
                <View style={styles.nameLine}>
                  <Text variant="bodyStrong" numberOfLines={1} style={styles.shrink}>{item.user.displayName || item.user.username}</Text>
                  {item.user.isVerified ? <Verified size={14} /> : null}
                </View>
                <Text variant="caption" muted numberOfLines={1}>
                  {item.isHost ? t('rooms.host') : tab === 'banned' ? t('rooms.bannedSince', { when: formatRelative(item.since, i18n.language) })
                    : t('rooms.joinedSince', { when: formatRelative(item.since, i18n.language) })}
                </Text>
              </View>
              {item.isHost ? null : (
                <Pressable onPress={() => act(item)} accessibilityRole="button" accessibilityLabel={t('rooms.memberOptions', { username: item.user.username })} style={styles.icon}>
                  <Icon name="more" color={colors.text} />
                </Pressable>
              )}
            </View>
          )}
          ListEmptyComponent={<Text muted style={[styles.textCenter, { padding: space.lg }]}>
            {list.isError ? errorMessage(list.error, t) : tab === 'banned' ? t('rooms.noBanned') : t('rooms.noMembers')}
          </Text>}
          onEndReached={() => { if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage(); }}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  textCenter: { textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  icon: { width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center' },
});
