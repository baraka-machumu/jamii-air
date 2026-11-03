// Who saw your story (App Flow §16.3 step 5; BR-ST-06), from "Seen by N" in the viewer: latest
// first, a heart beside those who liked it, a tap opens their profile. Only the author can open
// it; a story that has gone shows "This story is no longer available".
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { ApiError, errorMessage } from '@/api/errors';
import { useStoryViewers } from '@/api/stories';
import { Header } from '@/components/Header';
import { Icon } from '@/components/Icon';
import { Screen } from '@/components/Screen';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { UserRow } from '@/components/UserRow';
import { useTheme } from '@/theme/ThemeProvider';

export default function StoryViewers() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, space } = useTheme();
  const viewers = useStoryViewers(id);
  const items = viewers.data?.pages.flatMap((page) => page.items) ?? [];

  let body;
  if (viewers.isPending) {
    body = <Spinner style={styles.center} />;
  } else if (viewers.isError && items.length === 0) {
    const gone = viewers.error instanceof ApiError && viewers.error.status === 404;
    body = <Text muted style={[styles.center, styles.textCenter]}>{gone ? t('stories.gone') : errorMessage(viewers.error, t)}</Text>;
  } else {
    body = (
      <FlatList
        data={items}
        keyExtractor={(item) => item.user.id}
        renderItem={({ item }) => (
          <UserRow user={item.user} onPress={() => router.push({ pathname: '/u/[username]', params: { username: item.user.username } })}
            right={item.liked ? <View accessibilityLabel={t('stories.likedIt')}><Icon name="heart" size={20} color={colors.like} filled /></View> : null} />
        )}
        ListEmptyComponent={<Text muted style={[styles.textCenter, { padding: space.lg }]}>{t('stories.noViewers')}</Text>}
        onEndReached={() => { if (viewers.hasNextPage && !viewers.isFetchingNextPage) void viewers.fetchNextPage(); }}
        ListFooterComponent={viewers.isFetchingNextPage ? <ActivityIndicator color={colors.textMuted} style={{ padding: space.md }} /> : null}
        contentContainerStyle={{ paddingVertical: space.xs }}
      />
    );
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={t('stories.viewers')} />
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center' },
  textCenter: { textAlign: 'center' },
});
