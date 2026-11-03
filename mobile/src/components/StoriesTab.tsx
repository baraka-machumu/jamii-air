// Home · Stories (App Flow §16.3 step 1; BR-ST-04), in Baraza: your own story card on top — your
// avatar (ringed when you have a story, dashed while one is processing) and "Add to your story" —
// with the story you are sharing under it, then the people you follow who have a story as squircle
// tiles, two to a row: unseen first with a purple ring, seen after with a grey one. A tile opens
// the viewer, which then runs on through the tray. Empty: "No new stories. Add yours".
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/errors';
import { useMe } from '@/api/me';
import { type StoryTrayItem, useStoryTray } from '@/api/stories';
import { formatRelative } from '@/i18n/time';
import { runStoryPosting, useStoryPosting } from '@/stories/post';
import { useTheme } from '@/theme/ThemeProvider';
import { maxFontScale, radius, squircle, touchTarget } from '@/theme/tokens';
import { Button } from './Button';
import { Icon } from './Icon';
import { Spinner } from './Spinner';
import { StoryAvatar } from './StoryRing';
import { Text } from './Text';

export function StoriesTab() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, space } = useTheme();
  const tray = useStoryTray();
  const rows = tray.data ?? [];
  const mine = rows.find((row) => row.isMe);
  const others = rows.filter((row) => !row.isMe);

  const open = (row: StoryTrayItem) => router.push({ pathname: '/story/[userId]', params: { userId: row.author.id, from: 'tray' } });

  let list;
  if (tray.isPending) {
    list = <Spinner style={styles.center} />;
  } else if (tray.isError && rows.length === 0) {
    list = (
      <View style={[styles.center, { padding: space.md, gap: space.sm }]}>
        <Text muted style={styles.textCenter}>{errorMessage(tray.error, t)}</Text>
        <Button kind="secondary" label={t('common.retry')} onPress={() => void tray.refetch()} />
      </View>
    );
  }

  return (
    <FlatList
      testID="stories-tab"
      data={list ? [] : others}
      keyExtractor={(row) => row.author.id}
      numColumns={2}
      columnWrapperStyle={{ gap: 10 }}
      contentContainerStyle={{ paddingHorizontal: space.md, paddingBottom: 120, gap: 10 }}
      ListHeaderComponent={<MyStory row={mine} onOpen={mine && mine.storyCount > 0 ? () => open(mine) : undefined} />}
      renderItem={({ item }) => <Tile row={item} onPress={() => open(item)} />}
      ListEmptyComponent={list ?? (
        <View style={[styles.empty, { padding: space.lg }]}>
          <Icon name="story" size={32} color={colors.brand} />
          <Text variant="bodyStrong" style={styles.textCenter}>{t('stories.emptyTitle')}</Text>
          <Text muted style={styles.textCenter}>{t('stories.emptyBody')}</Text>
        </View>
      )}
      refreshControl={<RefreshControl refreshing={tray.isRefetching} onRefresh={() => void tray.refetch()}
        tintColor={colors.textMuted} colors={[colors.primary]} />}
    />
  );
}

function MyStory({ row, onOpen }: { row?: StoryTrayItem; onOpen?: () => void }) {
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, space } = useTheme();
  const me = useMe().data;
  const draft = useStoryPosting((s) => s.draft);
  const name = me?.displayName || me?.username || '';
  const has = (row?.storyCount ?? 0) > 0;

  return (
    <View style={{ gap: space.xs, marginBottom: space.xs }}>
      <View style={[styles.mine, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Pressable onPress={onOpen} disabled={!onOpen} accessibilityRole="button"
          accessibilityLabel={has ? t('stories.openYours') : t('stories.add')} hitSlop={4}>
          <StoryAvatar uri={me?.avatarUrl} name={name} size={56} ring={has ? 'seen' : null} processing={row?.processing} />
        </Pressable>
        <View style={styles.fill}>
          <Text variant="bodyStrong" numberOfLines={1}>{has ? t('stories.yours') : t('stories.add')}</Text>
          <Text variant="caption" muted numberOfLines={2}>
            {row?.processing ? t('stories.processing') : has ? t('stories.yoursBody', { count: row!.storyCount }) : t('stories.addBody')}
          </Text>
        </View>
        <Pressable onPress={() => router.push('/story/new')} accessibilityRole="button" accessibilityLabel={t('stories.new')}
          testID="story-add" style={[styles.plus, { backgroundColor: colors.primary }]}>
          <Icon name="plus" size={22} color={colors.onPrimary} />
        </Pressable>
      </View>
      {draft ? (
        <View testID="story-posting" style={[styles.posting, { backgroundColor: colors.surfaceMuted }]}>
          <Text variant="caption" style={styles.fill} accessibilityLiveRegion="polite">
            {draft.phase === 'failed' ? t('stories.postFailed') : t('stories.posting', { percent: Math.round(draft.progress * 100) })}
          </Text>
          {draft.phase === 'failed' ? (
            <>
              <Pressable onPress={() => void runStoryPosting(queryClient)} accessibilityRole="button" hitSlop={6}>
                <Text variant="caption" color={colors.brand}>{t('common.retry')}</Text>
              </Pressable>
              <Pressable onPress={() => useStoryPosting.getState().discard()} accessibilityRole="button" hitSlop={6}>
                <Text variant="caption" color={colors.textMuted}>{t('stories.discard')}</Text>
              </Pressable>
            </>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function Tile({ row, onPress }: { row: StoryTrayItem; onPress: () => void }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const unseen = row.unseenCount > 0;
  const name = row.author.displayName || row.author.username;
  return (
    <Pressable onPress={onPress} accessibilityRole="button"
      accessibilityLabel={unseen ? t('stories.tileNew', { username: row.author.username, count: row.unseenCount }) : t('stories.tileSeen', { username: row.author.username })}
      style={({ pressed }) => [styles.tile, { backgroundColor: unseen ? colors.brandSoft : colors.surface, borderColor: colors.border, opacity: pressed ? 0.85 : 1 }]}>
      <StoryAvatar uri={row.author.avatarUrl} name={name} size={64} ring={unseen ? 'unseen' : 'seen'} />
      <Text variant="bodyStrong" numberOfLines={1} maxFontSizeMultiplier={maxFontScale.compact}>{row.author.username}</Text>
      <Text variant="caption" muted numberOfLines={1} maxFontSizeMultiplier={maxFontScale.compact}>
        {unseen ? t('stories.newCount', { count: row.unseenCount }) : row.latestAt ? formatRelative(row.latestAt, i18n.language) : ''}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { paddingVertical: 48, alignItems: 'center' },
  textCenter: { textAlign: 'center' },
  empty: { alignItems: 'center', gap: 8 },
  mine: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth },
  plus: { width: touchTarget, height: touchTarget, borderRadius: squircle(touchTarget), alignItems: 'center', justifyContent: 'center' },
  posting: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10 },
  tile: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 16, paddingHorizontal: 8, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth },
});
