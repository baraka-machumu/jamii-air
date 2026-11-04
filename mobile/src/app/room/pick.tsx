// Udaku update from the Create menu (BR-BN-02): the rooms you host, to post in one, and Start a
// room. With none yet, it goes straight to Start a room.
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/errors';
import { useMyRooms } from '@/api/rooms';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { useTheme } from '@/theme/ThemeProvider';

export default function PickRoom() {
  const { t } = useTranslation();
  const router = useRouter();
  const { space } = useTheme();
  const mine = useMyRooms();
  const hosted = (mine.data?.pages.flatMap((page) => page.items) ?? []).filter((r) => r.isHost && !r.closed);

  useEffect(() => {
    if (mine.isSuccess && hosted.length === 0 && !mine.hasNextPage) router.replace('/room/new');
  }, [mine.isSuccess, mine.hasNextPage, hosted.length, router]);

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={t('rooms.postTo')} />
      {mine.isPending ? <Spinner style={styles.fill} /> : (
        <FlatList
          data={hosted}
          keyExtractor={(r) => r.id}
          renderItem={({ item }) => (
            <Pressable onPress={() => router.replace({ pathname: '/r/[id]', params: { id: item.id } })} accessibilityRole="button"
              accessibilityLabel={item.name} style={styles.row}>
              <Avatar uri={item.avatarUrl} name={item.name} size={44} />
              <Text variant="bodyStrong" numberOfLines={1} style={styles.fill}>{item.name}</Text>
            </Pressable>
          )}
          ListEmptyComponent={mine.isError ? <Text muted style={{ padding: space.lg }}>{errorMessage(mine.error, t)}</Text> : null}
          ListFooterComponent={<View style={{ paddingTop: space.md }}><Button kind="soft" label={t('rooms.start')} onPress={() => router.replace('/room/new')} /></View>}
          onEndReached={() => { if (mine.hasNextPage && !mine.isFetchingNextPage) void mine.fetchNextPage(); }}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
});
