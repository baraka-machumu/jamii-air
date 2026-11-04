// Story viewer (App Flow §16.3 step 3–5; BR-ST-05…08), full screen on black. One person's stories,
// oldest first, starting at the first one not seen yet. Progress bars on top, one per story; a
// photo shows for 5 s, a video for its length. Tap the right side for the next story, the left for
// the previous; hold to pause; swipe down (or ✕, or Back) to close; swipe left or right for the
// next or previous person in the tray when it was opened from there. Each story shown is marked
// seen. Someone else's story: a reply field (a Chat message to them with the story, BR-ST-07) and a
// heart, ⋯ → Report. Your own: "Seen by N" opens the viewers list, ⋯ → Delete.
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Animated, Easing, PanResponder, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorMessage } from '@/api/errors';
import { deleteStory, markStorySeen, setStoryLike, type Story, storyTrayKey, type StoryTrayItem, useUserStories } from '@/api/stories';
import { sendChat } from '@/chat/outbox';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { showActions } from '@/components/Sheet';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { showToast } from '@/components/Toast';
import { formatRelative } from '@/i18n/time';
import { openReport } from '@/safety/report';
import { overlay, touchTarget } from '@/theme/tokens';

/** How long a photo story stays up. */
export const PHOTO_STORY_MS = 5000;
const SWIPE = 60;

export default function StoryViewer() {
  const { userId, from } = useLocalSearchParams<{ userId: string; from?: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const stories = useUserStories(userId);
  const items = stories.data ?? [];

  let body;
  if (stories.isPending) {
    body = <Spinner style={styles.center} color={overlay.onScrim} />;
  } else if (items.length === 0) {
    body = (
      <View style={[styles.center, styles.gone]}>
        <Text color={overlay.onScrim} style={styles.textCenter}>{t('stories.gone')}</Text>
        <Pressable onPress={() => router.back()} accessibilityRole="button" style={styles.goneClose}>
          <Text variant="bodyStrong" color={overlay.onScrim}>{t('common.close')}</Text>
        </Pressable>
      </View>
    );
  } else {
    // Mounted once the stories are here, so it can start at the first one not seen yet.
    body = <Player key={userId} userId={userId} items={items} fromTray={from === 'tray'} />;
  }

  return (
    <View testID="story-viewer" style={[styles.fill, { backgroundColor: overlay.behindVideo }]}>
      <StatusBar style="light" />
      {body}
    </View>
  );
}

function Player({ userId, items, fromTray }: { userId: string; items: Story[]; fromTray: boolean }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  // The first story not seen yet (your own: the first), as the list was when the viewer opened.
  const [at, setAt] = useState(() => Math.max(0, items.findIndex((s) => !s.viewedByMe && !s.isMine)));
  const index = Math.min(at, items.length - 1);
  const [paused, setPaused] = useState(false);
  const [progress] = useState(() => new Animated.Value(0));
  const story = items[index]!;

  // The next or previous person in the tray, when the viewer was opened from it.
  const neighbour = useCallback((step: 1 | -1): string | undefined => {
    if (!fromTray) return undefined;
    const tray = (queryClient.getQueryData<StoryTrayItem[]>(storyTrayKey) ?? []).filter((row) => row.storyCount > 0);
    const at = tray.findIndex((row) => row.author.id === userId);
    return at === -1 ? undefined : tray[at + step]?.author.id;
  }, [fromTray, queryClient, userId]);

  const close = useCallback(() => router.back(), [router]);
  const toPerson = useCallback((step: 1 | -1) => {
    const next = neighbour(step);
    if (next) router.replace({ pathname: '/story/[userId]', params: { userId: next, from: 'tray' } });
    else if (step === 1) close();
  }, [neighbour, router, close]);

  const go = useCallback((step: 1 | -1) => {
    const target = index + step;
    if (target >= items.length) toPerson(1);
    else if (target < 0) toPerson(-1);
    else setAt(target);
  }, [index, items.length, toPerson]);

  // Seen as soon as it is on screen.
  useEffect(() => {
    void markStorySeen(queryClient, story);
  }, [story, queryClient]);

  // The progress bar runs the story's length, and moves on at the end; holding pauses it.
  const duration = story.media.kind === 'VIDEO' ? Math.max(1000, story.media.durationMs ?? PHOTO_STORY_MS) : PHOTO_STORY_MS;
  useEffect(() => { progress.setValue(0); }, [story.id, progress]);
  useEffect(() => {
    if (paused) return;
    let animation: Animated.CompositeAnimation | undefined;
    // From where the bar stands, so a resume after a hold continues instead of starting over.
    progress.stopAnimation((value) => {
      animation = Animated.timing(progress, { toValue: 1, duration: duration * (1 - value), easing: Easing.linear, useNativeDriver: false });
      animation.start(({ finished }) => { if (finished) go(1); });
    });
    return () => animation?.stop();
  }, [story, paused, duration, progress, go]);

  const swipe = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 12 || Math.abs(g.dx) > 12,
    onPanResponderGrant: () => setPaused(true),
    onPanResponderRelease: (_, g) => {
      setPaused(false);
      if (g.dy > SWIPE * 1.5 && Math.abs(g.dy) > Math.abs(g.dx)) close();
      else if (g.dx < -SWIPE) toPerson(1);
      else if (g.dx > SWIPE) toPerson(-1);
    },
    onPanResponderTerminate: () => setPaused(false),
  }), [close, toPerson]);

  const menu = () => {
    setPaused(true);
    const resume = () => setPaused(false);
    if (story.isMine) {
      showActions([{
        label: t('stories.delete'), destructive: true,
        onPress: () => Alert.alert(t('stories.deleteTitle'), undefined, [
          { text: t('common.cancel'), style: 'cancel', onPress: resume },
          { text: t('feed.delete'), style: 'destructive', onPress: () => void deleteStory(queryClient, story)
            .then(() => { showToast(t('stories.deleted')); if (items.length <= 1) close(); })
            .catch((error: unknown) => Alert.alert(t('stories.deleteFailed'), errorMessage(error, t))) },
        ]),
      }], { cancel: t('common.cancel') });
    } else {
      showActions([{ label: t('safety.report'), destructive: true, onPress: () => openReport({ type: 'STORY', id: story.id, user: story.author }) }],
        { cancel: t('common.cancel') });
    }
  };

  const [reply, setReply] = useState('');
  const sendReply = () => {
    const body = reply.trim();
    if (!body) return;
    setReply('');
    setPaused(false);
    void sendChat(queryClient, { recipientId: story.author.id, conversationId: null, kind: 'STORY_REPLY', body, storyId: story.id })
      .then((sent) => { if (sent) showToast(t('stories.replySent')); });
  };

  const like = () => {
    void setStoryLike(queryClient, story, !story.likedByMe).catch((error: unknown) => showToast(errorMessage(error, t)));
  };

  return (
    <View style={styles.fill} {...swipe.panHandlers}>
        <StoryMedia key={story.id} story={story} paused={paused} />
        {story.text ? (
          <View style={[styles.band, { backgroundColor: overlay.scrim }]} pointerEvents="none">
            <Text variant="bodyStrong" color={overlay.onScrim} style={styles.textCenter}>{story.text}</Text>
          </View>
        ) : null}

        {/* Tap zones: left back, right on; a hold pauses. */}
        <View style={styles.zones}>
          <Pressable testID="story-prev" style={styles.zoneLeft} onPress={() => go(-1)} onLongPress={() => setPaused(true)}
            onPressOut={() => setPaused(false)} delayLongPress={200}
            accessibilityRole="button" accessibilityLabel={t('stories.previous')} />
          <Pressable testID="story-next" style={styles.zoneRight} onPress={() => go(1)} onLongPress={() => setPaused(true)}
            onPressOut={() => setPaused(false)} delayLongPress={200}
            accessibilityRole="button" accessibilityLabel={t('stories.next')} />
        </View>

        <View style={[styles.top, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
          <View style={styles.bars} accessibilityLabel={t('stories.position', { position: index + 1, total: items.length })}>
            {items.map((s, i) => (
              <View key={s.id} style={styles.bar}>
                <Animated.View style={[styles.barFill, {
                  width: i < index ? '100%' : i > index ? '0%' : progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
                }]} />
              </View>
            ))}
          </View>
          <View style={styles.who}>
            <Avatar uri={story.author.avatarUrl} name={story.author.displayName || story.author.username} size={34} />
            <View style={styles.fill}>
              <Text variant="bodyStrong" color={overlay.onScrim} numberOfLines={1}>{story.isMine ? t('stories.yours') : story.author.username}</Text>
              <Text variant="caption" color={overlay.onScrim}>{formatRelative(story.createdAt, i18n.language)}</Text>
            </View>
            <Pressable onPress={menu} accessibilityRole="button" accessibilityLabel={t('feed.moreOptions')} style={styles.iconButton}>
              <Icon name="more" color={overlay.onScrim} />
            </Pressable>
            <Pressable onPress={close} accessibilityRole="button" accessibilityLabel={t('common.close')} style={styles.iconButton}>
              <Icon name="close" color={overlay.onScrim} />
            </Pressable>
          </View>
        </View>

        <View style={[styles.bottom, { paddingBottom: insets.bottom + 12 }]} pointerEvents="box-none">
          {story.isMine ? (
            <Pressable onPress={() => { setPaused(true); router.push({ pathname: '/story/viewers/[id]', params: { id: story.id } }); }}
              accessibilityRole="button" style={[styles.pill, { backgroundColor: overlay.glass }]}>
              <Text variant="bodyStrong" color={overlay.onScrim}>{t('stories.seenBy', { count: story.viewCount ?? 0 })}</Text>
            </Pressable>
          ) : (
            <View style={styles.replyRow}>
              {/* Reply (BR-ST-07): a Chat message to the author, with the story attached. Typing pauses. */}
              <TextInput value={reply} onChangeText={setReply} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}
                placeholder={t('stories.replyTo', { username: story.author.username })} placeholderTextColor={overlay.onOceanMuted}
                accessibilityLabel={t('stories.replyTo', { username: story.author.username })} maxLength={2000}
                returnKeyType="send" onSubmitEditing={sendReply} testID="story-reply"
                style={[styles.reply, { borderColor: overlay.glass, color: overlay.onScrim }]} />
              {reply.trim() ? (
                <Pressable onPress={sendReply} accessibilityRole="button" accessibilityLabel={t('chat.send')}
                  style={[styles.round, { backgroundColor: overlay.glass }]}>
                  <Icon name="send" size={22} color={overlay.onScrim} />
                </Pressable>
              ) : (
            <Pressable onPress={like} accessibilityRole="button" accessibilityState={{ selected: story.likedByMe }}
              accessibilityLabel={story.likedByMe ? t('stories.unlike') : t('stories.like')} testID="story-like"
              style={[styles.round, { backgroundColor: overlay.glass }]}>
              <Icon name="heart" size={26} color={story.likedByMe ? '#FF4D6D' : overlay.onScrim} filled={story.likedByMe} />
            </Pressable>
              )}
            </View>
          )}
        </View>
    </View>
  );
}

/** A photo, or the video playing once, muted while paused. */
function StoryMedia({ story, paused }: { story: Story; paused: boolean }) {
  const { t } = useTranslation();
  const label = t('stories.by', { username: story.author.username });
  if (story.media.kind === 'VIDEO') return <StoryVideo story={story} paused={paused} label={label} />;
  return (
    <Image source={story.media.url ? { uri: story.media.url } : null} style={StyleSheet.absoluteFill} contentFit="contain"
      placeholder={story.media.blurhash ? { blurhash: story.media.blurhash } : undefined} transition={120}
      accessibilityIgnoresInvertColors accessibilityLabel={label} />
  );
}

function StoryVideo({ story, paused, label }: { story: Story; paused: boolean; label: string }) {
  const player = useVideoPlayer(story.media.url, (instance) => { instance.loop = false; });
  useEffect(() => {
    if (paused) player.pause(); else player.play();
  }, [paused, player]);
  return (
    <View style={StyleSheet.absoluteFill} accessible accessibilityLabel={label}>
      {story.media.posterUrl ? <Image source={{ uri: story.media.posterUrl }} style={StyleSheet.absoluteFill} contentFit="contain" /> : null}
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  textCenter: { textAlign: 'center' },
  gone: { gap: 16, padding: 24 },
  goneClose: { minHeight: touchTarget, justifyContent: 'center', paddingHorizontal: 16 },
  band: { position: 'absolute', left: 0, right: 0, bottom: '22%', paddingHorizontal: 16, paddingVertical: 10 },
  zones: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, flexDirection: 'row' },
  zoneLeft: { flex: 1 },
  zoneRight: { flex: 2 },
  top: { position: 'absolute', left: 0, right: 0, top: 0, paddingHorizontal: 10, gap: 10 },
  bars: { flexDirection: 'row', gap: 4 },
  bar: { flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.35)', overflow: 'hidden' },
  barFill: { height: 3, backgroundColor: '#FFFFFF' },
  who: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconButton: { width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', paddingHorizontal: 16 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: touchTarget, borderRadius: 22, paddingHorizontal: 16 },
  replyRow: { flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'stretch' },
  reply: { flex: 1, minHeight: 48, borderRadius: 24, borderWidth: 1.5, paddingHorizontal: 18, fontSize: 15 },
  round: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
});
