// An Udaku room (App Flow §16.6 steps 2–5, 8; BR-UD-02…10), in Baraza: a header with the room's
// photo, name, verified mark, members and host, the mute bell (members) and ⋯ — Share, Report,
// Leave; for the host Edit room, Members, Delete room. The posts are cards, newest at the bottom,
// with a chip for each day. At the bottom: Join room (not a member); "Only the host posts here.
// React to join in." with Joined (a member; a tap leaves, after a confirm); or the host's
// composer — photos, a video, a poll, text, Send. Opening the room reads it (BR-UD-06/08). A closed
// room says it was closed for breaking the rules, and tells its host why. Also the target of the
// share link /r/:id, the only way into an unlisted room.
import { useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { errorMessage } from '@/api/errors';
import {
  deleteRoom, markRoomRead, MAX_ROOM_POST, type Room, type RoomPost, setJoined, setRoomMuted, useRoom, useRoomPosts,
} from '@/api/rooms';
import { Avatar } from '@/components/Avatar';
import { BackButton } from '@/components/BackButton';
import { Button } from '@/components/Button';
import { Icon } from '@/components/Icon';
import { useAndroidKeyboardHeight } from '@/components/keyboard';
import { PhotoViewer } from '@/components/PhotoViewer';
import { RoomPostCard } from '@/components/rooms/RoomPostCard';
import { Verified } from '@/components/rooms/Verified';
import { Screen } from '@/components/Screen';
import { type SheetAction, showActions } from '@/components/Sheet';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { showToast } from '@/components/Toast';
import { shareLink } from '@/engagement/share';
import { formatCount } from '@/i18n/format';
import { formatDay } from '@/i18n/time';
import { type PickedImage, type PickedVideo, pickImages, pickVideo } from '@/media/pickImage';
import { newPostKey, type RoomPostDraft, sendRoomPost } from '@/rooms/post';
import { openReport } from '@/safety/report';
import { useTheme } from '@/theme/ThemeProvider';
import { bubble, touchTarget } from '@/theme/tokens';

type Row = { type: 'post'; post: RoomPost } | { type: 'day'; key: string; label: string };

export default function RoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const room = useRoom(id);
  if (!room.data) {
    return (
      <Screen edges={['top', 'bottom']}>
        <BackButton />
        {room.isError ? <Text muted style={styles.textCenter}>{errorMessage(room.error, t)}</Text> : <Spinner style={styles.fill} />}
      </Screen>
    );
  }
  return <RoomView room={room.data} />;
}

function RoomView({ room }: { room: Room }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, space } = useTheme();
  const keyboard = useAndroidKeyboardHeight();
  const posts = useRoomPosts(room.id, !room.closed);
  const [viewing, setViewing] = useState<{ post: RoomPost; index: number } | null>(null);
  const items = useMemo(() => posts.data?.pages.flatMap((page) => page.items) ?? [], [posts.data]);
  const newest = items[0]?.id;

  // Members read the room while it is open; the host's own posts are already read.
  const reading = room.isMember && !room.closed && !room.isHost;
  useFocusEffect(useCallback(() => {
    if (reading) void markRoomRead(queryClient, room.id);
  }, [reading, queryClient, room.id]));
  useEffect(() => {
    if (reading && newest) void markRoomRead(queryClient, room.id);
  }, [reading, newest, queryClient, room.id]);

  const rows = useMemo(() => {
    // Newest first (the list is inverted): a day's chip goes after its oldest post.
    const out: Row[] = [];
    items.forEach((post, i) => {
      out.push({ type: 'post', post });
      const day = post.createdAt.slice(0, 10);
      if (day !== items[i + 1]?.createdAt.slice(0, 10)) out.push({ type: 'day', key: `day-${day}`, label: formatDay(post.createdAt, i18n.language) });
    });
    return out;
  }, [items, i18n.language]);

  const fail = (error: unknown) => showToast(errorMessage(error, t));
  const leave = () => Alert.alert(t('rooms.leaveTitle', { name: room.name }), t('rooms.leaveBody'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('rooms.leave'), style: 'destructive', onPress: () => void setJoined(queryClient, room.id, false).catch(fail) },
  ]);

  const menu = () => {
    const actions: SheetAction[] = [{ label: t('rooms.share'), onPress: () => void shareLink(room.shareUrl) }];
    if (room.isHost) {
      if (!room.closed) actions.push({ label: t('rooms.edit'), onPress: () => router.push({ pathname: '/room/new', params: { id: room.id } }) });
      actions.push({ label: t('rooms.membersTitle'), onPress: () => router.push({ pathname: '/room/members/[id]', params: { id: room.id } }) });
      actions.push({
        label: t('rooms.delete'), destructive: true,
        onPress: () => Alert.alert(t('rooms.deleteTitle', { name: room.name }), t('rooms.deleteBody'), [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('feed.delete'), style: 'destructive', onPress: () => void deleteRoom(queryClient, room.id).then(() => router.back()).catch(fail) },
        ]),
      });
    } else {
      actions.push({ label: t('safety.report'), destructive: true, onPress: () => openReport({ type: 'ROOM', id: room.id, user: room.host }) });
      if (room.isMember) actions.push({ label: t('rooms.leave'), destructive: true, onPress: leave });
    }
    showActions(actions, { cancel: t('common.cancel') });
  };

  const hostName = room.host.displayName || room.host.username;

  return (
    <Screen edges={['top', 'bottom']} padded={false}>
      <KeyboardAvoidingView style={[styles.fill, { paddingBottom: keyboard }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.header, { paddingHorizontal: space.sm, borderBottomColor: colors.border }]}>
          <BackButton />
          <Avatar uri={room.avatarUrl} name={room.name} size={40} />
          <View style={styles.fill}>
            <View style={styles.nameLine}>
              <Text variant="bodyStrong" numberOfLines={1} accessibilityRole="header" style={styles.shrink}>{room.name}</Text>
              {room.isVerified ? <Verified size={15} /> : null}
            </View>
            <Text variant="caption" muted numberOfLines={1}>
              {t('rooms.headerLine', { members: t('rooms.members', { count: room.memberCount, formatted: formatCount(room.memberCount, i18n.language) }), host: hostName })}
            </Text>
          </View>
          {room.isMember && !room.closed ? (
            <Pressable onPress={() => void setRoomMuted(queryClient, room.id, !room.muted)
              .then(() => showToast(room.muted ? t('rooms.unmuted') : t('rooms.mutedToast'))).catch(fail)}
              accessibilityRole="switch" accessibilityState={{ checked: !room.muted }} accessibilityLabel={t('rooms.notifications')} style={styles.icon}>
              <Icon name={room.muted ? 'muted' : 'bell'} color={room.muted ? colors.textMuted : colors.text} />
            </Pressable>
          ) : null}
          <Pressable onPress={menu} accessibilityRole="button" accessibilityLabel={t('rooms.options')} style={styles.icon}>
            <Icon name="more" color={colors.text} />
          </Pressable>
        </View>

        {room.closed ? (
          <View testID="room-closed" style={[styles.center, { padding: space.lg, gap: space.xs }]}>
            <Icon name="lock" size={32} color={colors.danger} />
            <Text variant="bodyStrong" style={styles.textCenter}>{t('rooms.closed')}</Text>
            {room.closedReason ? <Text muted style={styles.textCenter}>{t('rooms.closedWhy', { reason: room.closedReason })}</Text> : null}
          </View>
        ) : (
          <View style={styles.fill}>
            {posts.isPending ? <Spinner style={styles.center} /> : (
              <FlatList
                testID="room-posts"
                inverted
                data={rows}
                keyExtractor={(row) => (row.type === 'post' ? row.post.id : row.key)}
                renderItem={({ item }) => item.type === 'day' ? (
                  <View style={styles.dayWrap}><Text variant="caption" muted style={[styles.day, { backgroundColor: colors.surfaceMuted }]}>{item.label}</Text></View>
                ) : (
                  <View style={{ paddingVertical: 5 }}>
                    <RoomPostCard room={room} post={item.post} onPhoto={(index) => setViewing({ post: item.post, index })} />
                  </View>
                )}
                onEndReached={() => { if (posts.hasNextPage && !posts.isFetchingNextPage) void posts.fetchNextPage(); }}
                ListFooterComponent={posts.isFetchingNextPage ? <ActivityIndicator color={colors.textMuted} style={{ padding: space.md }} /> : null}
                ListEmptyComponent={
                  <View style={[styles.empty, { padding: space.lg }]}>
                    <Avatar uri={room.avatarLargeUrl ?? room.avatarUrl} name={room.name} size={80} />
                    <Text variant="bodyStrong" style={styles.textCenter}>{room.name}</Text>
                    {room.about ? <Text muted style={styles.textCenter}>{room.about}</Text> : null}
                    <Text muted style={styles.textCenter}>{room.isHost ? t('rooms.firstPostHost') : t('rooms.noPosts')}</Text>
                  </View>
                }
                contentContainerStyle={{ paddingHorizontal: space.sm, paddingVertical: space.sm, flexGrow: 1 }}
                keyboardShouldPersistTaps="handled"
              />
            )}
          </View>
        )}

        {room.closed ? null : room.isHost ? (
          <Composer room={room} />
        ) : room.isMember ? (
          <View style={[styles.bar, { borderTopColor: colors.border, padding: space.sm }]}>
            <Text variant="caption" muted style={styles.fill}>{t('rooms.onlyHost')}</Text>
            <Button kind="secondary" label={t('rooms.joined')} onPress={leave} accessibilityHint={t('rooms.leaveHint')} />
          </View>
        ) : (
          <View style={[styles.bar, { borderTopColor: colors.border, padding: space.sm }]}>
            <Button label={t('rooms.joinRoom')} onPress={() => void setJoined(queryClient, room.id, true).catch(fail)} style={styles.fill} />
          </View>
        )}
      </KeyboardAvoidingView>

      {viewing ? (
        <PhotoViewer photos={viewing.post.media.filter((m) => m.kind === 'IMAGE')} start={viewing.index}
          label={t('rooms.photoIn', { name: room.name })} onClose={() => setViewing(null)} />
      ) : null}
    </Screen>
  );
}

/** The host's composer: photos (≤ 10) or one video, with optional text, or text alone; Poll opens its own screen. */
function Composer({ room }: { room: Room }) {
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, space } = useTheme();
  const [body, setBody] = useState('');
  const [photos, setPhotos] = useState<PickedImage[]>([]);
  const [video, setVideo] = useState<PickedVideo | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const key = useRef(newPostKey());
  const busy = progress !== null;
  const ready = !busy && (body.trim().length > 0 || photos.length > 0 || !!video);

  const addPhotos = async () => {
    const picked = await pickImages(10, t);
    if (picked.length > 0) { setPhotos(picked); setVideo(null); key.current = newPostKey(); }
  };
  const addVideo = async () => {
    const picked = await pickVideo('library', t);
    if (picked) { setVideo(picked); setPhotos([]); key.current = newPostKey(); }
  };

  const send = async () => {
    if (!ready) return;
    const draft: RoomPostDraft = video ? { kind: 'VIDEO', body, video }
      : photos.length > 0 ? { kind: 'PHOTO', body, photos } : { kind: 'TEXT', body };
    setProgress(0);
    try {
      await sendRoomPost(queryClient, room.id, draft, key.current, setProgress);
      setBody(''); setPhotos([]); setVideo(null);
      key.current = newPostKey();
    } catch (error) {
      showToast(errorMessage(error, t)); // the draft and its key stay: Send again is the same post
    } finally {
      setProgress(null);
    }
  };

  const attached = video ? t('rooms.videoAttached') : photos.length > 0 ? t('rooms.photosAttached', { count: photos.length }) : null;

  return (
    <View style={[styles.composerWrap, { borderTopColor: colors.border, paddingHorizontal: space.sm }]}>
      {attached ? (
        <View style={[styles.attached, { backgroundColor: colors.accentSoft }]}>
          <Icon name={video ? 'video' : 'image'} size={16} color={colors.accent} />
          <Text variant="caption" color={colors.accent} style={styles.fill}>{busy ? t('rooms.uploading', { percent: Math.round((progress ?? 0) * 100) }) : attached}</Text>
          {busy ? null : (
            <Pressable onPress={() => { setPhotos([]); setVideo(null); }} accessibilityRole="button" accessibilityLabel={t('rooms.removeMedia')} hitSlop={8}>
              <Icon name="close" size={16} color={colors.accent} />
            </Pressable>
          )}
        </View>
      ) : null}
      <View style={styles.composer}>
        <Pressable onPress={() => void addPhotos()} disabled={busy} accessibilityRole="button" accessibilityLabel={t('rooms.addPhotos')} style={styles.icon}>
          <Icon name="image" color={colors.accent} />
        </Pressable>
        <Pressable onPress={() => void addVideo()} disabled={busy} accessibilityRole="button" accessibilityLabel={t('rooms.addVideo')} style={styles.icon}>
          <Icon name="video" color={colors.accent} />
        </Pressable>
        <Pressable onPress={() => router.push({ pathname: '/room/poll/[id]', params: { id: room.id } })} disabled={busy}
          accessibilityRole="button" accessibilityLabel={t('rooms.newPoll')} testID="room-new-poll" style={styles.icon}>
          <Icon name="poll" color={colors.accent} />
        </Pressable>
        <TextInput value={body} onChangeText={setBody} placeholder={t('rooms.placeholder')} placeholderTextColor={colors.textMuted}
          accessibilityLabel={t('rooms.placeholder')} multiline maxLength={MAX_ROOM_POST} editable={!busy}
          style={[styles.input, { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border }]} />
        <Pressable onPress={() => void send()} disabled={!ready} accessibilityRole="button" accessibilityLabel={t('rooms.post')}
          accessibilityState={{ disabled: !ready, busy }} style={styles.icon}>
          <View style={[styles.sendBubble, bubble(44, 'bottomRight'), { backgroundColor: ready ? colors.primary : colors.surfaceMuted }]}>
            {busy ? <ActivityIndicator color={colors.textMuted} /> : (
              <Icon name="send" size={20} color={ready ? colors.onPrimary : colors.textMuted} strokeWidth={2.4} />
            )}
          </View>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  textCenter: { textAlign: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 60, borderBottomWidth: StyleSheet.hairlineWidth },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  icon: { width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center' },
  dayWrap: { alignItems: 'center', paddingVertical: 8 },
  day: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 3, overflow: 'hidden' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6, transform: [{ scaleY: -1 }] },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: StyleSheet.hairlineWidth },
  composerWrap: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 8, gap: 6 },
  attached: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  input: { flex: 1, minHeight: 42, maxHeight: 120, borderRadius: 21, borderWidth: 1, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, fontSize: 15 },
  sendBubble: { alignItems: 'center', justifyContent: 'center' },
});
