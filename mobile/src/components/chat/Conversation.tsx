// One chat (App Flow §16.7 steps 2–7; BR-CH-01…10), in Baraza: a header with the other person
// (a tap opens their profile) and ⋯ (Mute, Block, Report, Delete chat); the messages as bubbles,
// yours purple on the right, theirs white on the left, newest at the bottom, with a chip for each
// day; ticks on yours (BR-CH-03); "typing…"; and the composer — photo, text (2,000), Send. A picked
// photo waits above the box as a small preview (✕ takes it off) so words can go with it as its
// caption; Send sends both as one message.
//
// A message shows at once as "Sending…" and turns into "Not sent · Tap to retry" if it fails; a
// retry is the same message (src/chat/outbox.ts). A long-press: Copy, Delete for everyone (yours),
// Report (theirs). A photo opens full screen; a shared post opens the post; a story reply shows
// the story while it lasts.
//
// Requests (BR-CH-04): in your Requests the chat shows "X wants to send you a message" with Accept
// · Delete · Block, and writing back accepts it. Your own request waits with "X has not accepted
// your message request yet", and no second message can be sent. Across a block there is no
// composer. Opening the chat reads it.
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { type ReactNode, useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import {
  answerRequest, type ChatHead, type ChatMessage, clearChat, deleteMessage, markRead, setMuted, useMessages,
} from '@/api/chat';
import { errorMessage } from '@/api/errors';
import type { PostMediaItem } from '@/api/posts';
import { useOpenChat } from '@/chat/open';
import { emitTyping, useIsTyping } from '@/chat/socket';
import { discardPending, type PendingMessage, runPending, sendChat, useOutbox, useSentPhotos } from '@/chat/outbox';
import { copyText } from '@/engagement/share';
import { formatDay, formatTime } from '@/i18n/time';
import { type PickedImage, pickImage } from '@/media/pickImage';
import { confirmBlock } from '@/safety/block';
import { openReport } from '@/safety/report';
import { useSession } from '@/stores/session';
import { useTheme } from '@/theme/ThemeProvider';
import { bubble, squircle, touchTarget } from '@/theme/tokens';
import { Avatar } from '../Avatar';
import { BackButton } from '../BackButton';
import { Button } from '../Button';
import { Icon } from '../Icon';
import { useAndroidKeyboardHeight } from '../keyboard';
import { PhotoViewer } from '../PhotoViewer';
import { type SheetAction, showActions } from '../Sheet';
import { Spinner } from '../Spinner';
import { Text } from '../Text';
import { showToast } from '../Toast';
import { Ticks } from './Ticks';

export const MAX_MESSAGE = 2000;
/** A photo's width in a bubble. */
const PHOTO_WIDTH = 220;

type Row =
  | { type: 'message'; message: ChatMessage }
  | { type: 'pending'; pending: PendingMessage }
  | { type: 'day'; key: string; label: string };

export function Conversation({ head }: { head: ChatHead }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, space } = useTheme();
  const keyboard = useAndroidKeyboardHeight();
  const me = useSession((s) => s.user?.id);
  const conversationId = head.conversationId;
  const messages = useMessages(conversationId);
  const pending = useOutbox((s) => s.items).filter((p) => p.recipientId === head.other.id);
  const [draft, setDraft] = useState('');
  const [photo, setPhoto] = useState<PickedImage | null>(null);
  const input = useRef<TextInput>(null);
  const [viewing, setViewing] = useState<{ url: string; width: number | null; height: number | null } | null>(null);
  const name = head.other.displayName || head.other.username;

  // Read on opening and while open; its pushes are not toasted.
  useFocusEffect(useCallback(() => {
    if (!conversationId) return;
    useOpenChat.setState({ conversationId });
    if (head.myState !== 'DECLINED') void markRead(queryClient, conversationId);
    return () => useOpenChat.setState({ conversationId: null });
  }, [conversationId, head.myState, queryClient]));

  const typing = useIsTyping(conversationId);

  const rows = useMemo(() => {
    const list: Row[] = [
      ...[...pending].reverse().map((p): Row => ({ type: 'pending', pending: p })),
      ...(messages.data?.pages.flatMap((page) => page.items) ?? []).map((m): Row => ({ type: 'message', message: m })),
    ];
    // Newest first (the list is inverted): a day's chip goes after its oldest message.
    const out: Row[] = [];
    list.forEach((row, i) => {
      out.push(row);
      const day = (r: Row | undefined) => (r && r.type !== 'day' ? (r.type === 'message' ? r.message.createdAt : r.pending.createdAt).slice(0, 10) : null);
      const here = day(row);
      if (here && here !== day(list[i + 1])) {
        const at = row.type === 'message' ? row.message.createdAt : row.type === 'pending' ? row.pending.createdAt : '';
        out.push({ type: 'day', key: `day-${here}-${i}`, label: formatDay(at, i18n.language) });
      }
    });
    return out;
  }, [pending, messages.data, i18n.language]);

  const canSend = !!photo || !!draft.trim();

  const send = () => {
    const body = draft.trim();
    if (!canSend || !head.canSend) return;
    setDraft('');
    setPhoto(null);
    void sendChat(queryClient, photo
      ? { recipientId: head.other.id, conversationId, kind: 'PHOTO', photo, body: body || undefined }
      : { recipientId: head.other.id, conversationId, kind: 'TEXT', body });
  };

  /** The photo waits above the box for a caption; Send sends it. */
  const pickPhoto = async () => {
    const picked = await pickImage('library', t);
    if (!picked) return;
    setPhoto(picked);
    input.current?.focus();
  };

  const onType = (text: string) => {
    setDraft(text);
    if (conversationId && text.trim()) emitTyping(conversationId);
  };

  const messageMenu = (m: ChatMessage) => {
    if (m.deleted) return;
    const mine = m.senderId === me;
    const actions: SheetAction[] = [];
    if (m.body) actions.push({ label: t('chat.copy'), onPress: () => void copyText(m.body!, t('chat.copied')) });
    if (mine) {
      actions.push({
        label: t('chat.deleteForEveryone'), destructive: true,
        onPress: () => Alert.alert(t('chat.deleteMessageTitle'), t('chat.deleteMessageBody'), [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('feed.delete'), style: 'destructive', onPress: () => void deleteMessage(queryClient, m).catch((error: unknown) => showToast(errorMessage(error, t))) },
        ]),
      });
    } else {
      actions.push({ label: t('safety.report'), destructive: true, onPress: () => openReport({ type: 'MESSAGE', id: m.id, user: head.other }) });
    }
    showActions(actions, { cancel: t('common.cancel') });
  };

  const chatMenu = () => {
    const actions: SheetAction[] = [];
    if (conversationId) {
      actions.push({ label: head.muted ? t('chat.unmute') : t('chat.mute'), onPress: () => void setMuted(queryClient, conversationId, !head.muted)
        .then(() => showToast(head.muted ? t('chat.unmuted') : t('chat.muted')))
        .catch((error: unknown) => showToast(errorMessage(error, t))) });
    }
    if (!head.blocked) actions.push({ label: t('safety.block'), destructive: true, onPress: () => confirmBlock(head.other) });
    actions.push({ label: t('safety.report'), destructive: true, onPress: () => openReport({ type: 'USER', id: head.other.id, user: head.other }) });
    if (conversationId) {
      actions.push({
        label: t('chat.deleteChat'), destructive: true,
        onPress: () => Alert.alert(t('chat.deleteChatTitle'), t('chat.deleteChatBody'), [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('feed.delete'), style: 'destructive', onPress: () => void clearChat(queryClient, conversationId).then(() => router.back())
            .catch((error: unknown) => showToast(errorMessage(error, t))) },
        ]),
      });
    }
    showActions(actions, { cancel: t('common.cancel') });
  };

  const answer = (accept: boolean) => {
    if (!conversationId) return;
    void answerRequest(queryClient, conversationId, accept)
      .then(() => { if (!accept) router.back(); })
      .catch((error: unknown) => showToast(errorMessage(error, t)));
  };

  const requested = head.myState === 'REQUESTED';
  const waiting = head.theirState !== 'ACTIVE' && !head.canSend && !head.blocked;

  return (
    <KeyboardAvoidingView style={[styles.fill, { paddingBottom: keyboard }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.header, { paddingHorizontal: space.sm, borderBottomColor: colors.border }]}>
        <BackButton />
        <Pressable onPress={() => router.push({ pathname: '/u/[username]', params: { username: head.other.username } })}
          accessibilityRole="button" accessibilityLabel={head.other.username} style={styles.who}>
          <Avatar uri={head.other.avatarUrl} name={name} size={38} />
          <View style={styles.fill}>
            <Text variant="bodyStrong" numberOfLines={1}>{name}</Text>
            <Text variant="caption" color={typing ? colors.brand : colors.textMuted} numberOfLines={1}>
              {typing ? t('chat.typing') : `@${head.other.username}`}
            </Text>
          </View>
        </Pressable>
        <Pressable onPress={chatMenu} accessibilityRole="button" accessibilityLabel={t('chat.options')} style={styles.icon}>
          <Icon name="more" color={colors.text} />
        </Pressable>
      </View>

      {requested ? (
        <View testID="chat-request" style={[styles.notice, { backgroundColor: colors.brandSoft, margin: space.sm }]}>
          <Text variant="bodyStrong">{t('chat.requestTitle', { username: head.other.username })}</Text>
          <Text variant="caption" muted>{t('chat.requestBody')}</Text>
          <View style={styles.answers}>
            <Button label={t('chat.accept')} onPress={() => answer(true)} style={styles.fill} />
            <Button kind="secondary" label={t('feed.delete')} onPress={() => answer(false)} style={styles.fill} />
            <Button kind="secondary" label={t('safety.block')} onPress={() => confirmBlock(head.other)} style={styles.fill} />
          </View>
        </View>
      ) : null}

      <View style={styles.fill}>
        {conversationId && messages.isPending ? <Spinner style={styles.center} /> : (
          <FlatList
            testID="messages"
            inverted
            data={rows}
            keyExtractor={(row) => (row.type === 'message' ? row.message.id : row.type === 'pending' ? row.pending.clientId : row.key)}
            renderItem={({ item }) => {
              if (item.type === 'day') {
                return <View style={styles.dayWrap}><Text variant="caption" muted style={[styles.day, { backgroundColor: colors.surfaceMuted }]}>{item.label}</Text></View>;
              }
              if (item.type === 'pending') {
                return <PendingBubble pending={item.pending} onRetry={() => void runPending(queryClient, item.pending.clientId)} onDiscard={() => discardPending(item.pending.clientId)} />;
              }
              return (
                <Bubble message={item.message} mine={item.message.senderId === me} head={head}
                  onLongPress={() => messageMenu(item.message)}
                  onPhoto={(url, w, h) => setViewing({ url, width: w, height: h })}
                  onPost={(postId) => router.push({ pathname: '/p/[id]', params: { id: postId } })}
                  onStory={(userId) => router.push({ pathname: '/story/[userId]', params: { userId } })} />
              );
            }}
            onEndReached={() => { if (messages.hasNextPage && !messages.isFetchingNextPage) void messages.fetchNextPage(); }}
            ListFooterComponent={messages.isFetchingNextPage ? <ActivityIndicator color={colors.textMuted} style={{ padding: space.md }} /> : null}
            ListEmptyComponent={
              <View style={[styles.emptyWrap, { padding: space.lg }]}>
                <Avatar uri={head.other.avatarUrl} name={name} size={72} />
                <Text variant="bodyStrong">{name}</Text>
                <Text muted style={styles.textCenter}>{t('chat.startBody', { username: head.other.username })}</Text>
              </View>
            }
            contentContainerStyle={{ paddingHorizontal: space.sm, paddingVertical: space.sm, flexGrow: 1 }}
            keyboardShouldPersistTaps="handled"
          />
        )}
      </View>

      {head.blocked ? (
        <Text muted style={[styles.textCenter, { padding: space.md }]}>{t('chat.blocked')}</Text>
      ) : waiting ? (
        <Text testID="chat-waiting" muted style={[styles.textCenter, { padding: space.md }]}>{t('chat.waiting', { username: head.other.username })}</Text>
      ) : (
        <View style={[styles.composerWrap, { borderTopColor: colors.border, paddingHorizontal: space.sm }]}>
          {photo ? (
            <View testID="chat-attachment" style={[styles.attachment, { backgroundColor: colors.surfaceMuted }]}>
              <Image source={{ uri: photo.uri }} style={styles.attachmentThumb} contentFit="cover" accessibilityIgnoresInvertColors />
              <Text variant="caption" muted style={styles.fill} numberOfLines={2}>{t('chat.captionHint')}</Text>
              <Pressable onPress={() => setPhoto(null)} accessibilityRole="button" accessibilityLabel={t('chat.removePhoto')} style={styles.icon}>
                <Icon name="close" size={20} color={colors.text} />
              </Pressable>
            </View>
          ) : null}
          <View style={styles.composer}>
            <Pressable onPress={() => void pickPhoto()} accessibilityRole="button" accessibilityLabel={photo ? t('chat.changePhoto') : t('chat.sendPhoto')} style={styles.icon}>
              <Icon name="image" color={colors.brand} />
            </Pressable>
            <TextInput ref={input} value={draft} onChangeText={onType} placeholder={photo ? t('chat.captionPlaceholder') : t('chat.placeholder')}
              placeholderTextColor={colors.textMuted} accessibilityLabel={photo ? t('chat.captionPlaceholder') : t('chat.placeholder')} multiline maxLength={MAX_MESSAGE}
              style={[styles.input, { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border }]} />
            <Pressable onPress={send} disabled={!canSend} accessibilityRole="button" accessibilityLabel={t('chat.send')}
              accessibilityState={{ disabled: !canSend }} style={styles.icon}>
              <View style={[styles.sendBubble, bubble(44, 'bottomRight'), { backgroundColor: canSend ? colors.primary : colors.surfaceMuted }]}>
                <Icon name="send" size={20} color={canSend ? colors.onPrimary : colors.textMuted} strokeWidth={2.4} />
              </View>
            </Pressable>
          </View>
        </View>
      )}

      {viewing ? (
        <PhotoViewer photos={[{ id: 'chat-photo', kind: 'IMAGE', url: viewing.url, width: viewing.width, height: viewing.height, blurhash: null, thumbUrl: null, posterUrl: null, durationMs: null } as PostMediaItem]}
          start={0} label={t('chat.photoFrom', { username: head.other.username })} onClose={() => setViewing(null)} />
      ) : null}
    </KeyboardAvoidingView>
  );
}

function Bubble({ message: m, mine, head, onLongPress, onPhoto, onPost, onStory }: {
  message: ChatMessage; mine: boolean; head: ChatHead; onLongPress: () => void;
  onPhoto: (url: string, width: number | null, height: number | null) => void;
  onPost: (postId: string) => void; onStory: (userId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const me = useSession((s) => s.user?.id);
  const local = useSentPhotos((s) => (mine && m.kind === 'PHOTO' ? s.byId[m.id] : undefined));
  const ink = mine ? colors.onBrand : colors.text;
  const shape = mine
    ? { backgroundColor: colors.brand, borderBottomRightRadius: 6 }
    : { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: StyleSheet.hairlineWidth, borderBottomLeftRadius: 6 };

  let content;
  if (m.deleted) {
    content = <Text variant="caption" color={ink} style={styles.italic}>{t('chat.deleted')}</Text>;
  } else if (m.kind === 'PHOTO') {
    const photo = m.photo;
    // Until the server's copy is ready, your own photo shows from the phone.
    const url = photo?.url ?? local?.uri ?? null;
    const width = photo?.width ?? local?.width ?? null;
    const height = photo?.height ?? local?.height ?? null;
    const failed = photo?.status === 'FAILED';
    content = (
      <PhotoWithCaption caption={m.body} ink={ink}>
        {url ? (
          <Pressable onPress={() => onPhoto(url, width, height)} accessibilityRole="button" accessibilityLabel={t('chat.photo')}>
            <Image source={photo?.url ? { uri: url, cacheKey: photo.id } : { uri: url }} placeholder={photo?.blurhash ? { blurhash: photo.blurhash } : undefined}
              style={[styles.photo, { aspectRatio: photoRatio(width, height) }]} contentFit="cover" accessibilityIgnoresInvertColors />
          </Pressable>
        ) : (
          <View testID="chat-photo-waiting" style={[styles.photo, styles.photoWaiting, { aspectRatio: photoRatio(width, height), backgroundColor: colors.surfaceMuted }]}>
            {failed ? null : <ActivityIndicator color={colors.textMuted} />}
            <Text variant="caption" muted>{failed ? t('chat.photoFailed') : t('chat.photoProcessing')}</Text>
          </View>
        )}
      </PhotoWithCaption>
    );
  } else if (m.kind === 'POST' && m.post) {
    const post = m.post;
    content = (
      <Pressable onPress={() => post.available && onPost(post.postId)} disabled={!post.available} accessibilityRole="button"
        style={[styles.card, { backgroundColor: colors.bg }]}>
        {post.thumbUrl ? <Image source={{ uri: post.thumbUrl }} style={styles.cardThumb} contentFit="cover" accessibilityIgnoresInvertColors /> : null}
        <View style={styles.fill}>
          <Text variant="caption" muted>{post.available ? `@${post.authorUsername ?? ''}` : t('chat.postGone')}</Text>
          {post.caption ? <Text numberOfLines={2}>{post.caption}</Text> : null}
        </View>
      </Pressable>
    );
  } else {
    content = (
      <View style={{ gap: 6 }}>
        {m.kind === 'STORY_REPLY' && m.story ? (
          <Pressable onPress={() => m.story!.available && onStory(mine ? head.other.id : me ?? '')} disabled={!m.story.available}
            accessibilityRole="button" style={styles.storyRef}>
            {m.story.thumbUrl ? <Image source={{ uri: m.story.thumbUrl }} style={styles.storyThumb} contentFit="cover" accessibilityIgnoresInvertColors /> : null}
            {/* flexShrink, not flex: 1 — flex gives the label no width of its own, so a short reply
                ("Good look") set the bubble's width and the label wrapped a few letters a line. */}
            <Text variant="caption" color={ink} style={styles.shrink}>
              {m.story.available ? (mine ? t('chat.repliedToTheirStory') : t('chat.repliedToYourStory')) : t('chat.storyGone')}
            </Text>
          </Pressable>
        ) : null}
        <Text color={ink} selectable>{m.body}</Text>
      </View>
    );
  }

  return (
    <View style={[styles.row, mine && styles.rowMine]}>
      <View style={[styles.column, mine && styles.columnMine]}>
        <Pressable onLongPress={onLongPress} delayLongPress={350} accessibilityActions={[{ name: 'longpress' }]} onAccessibilityAction={onLongPress}
          style={[styles.bubble, m.kind === 'PHOTO' && !m.deleted ? styles.bubblePhoto : null, shape]}>
          {content}
        </Pressable>
        <View style={styles.meta}>
          <Text variant="caption" muted>{formatTime(m.createdAt, i18n.language)}</Text>
          {mine && !m.deleted ? <Ticks messageId={m.id} readUpTo={head.theirReadUpTo} deliveredUpTo={head.theirDeliveredUpTo} /> : null}
        </View>
      </View>
    </View>
  );
}

function PendingBubble({ pending, onRetry, onDiscard }: { pending: PendingMessage; onRetry: () => void; onDiscard: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const failed = pending.state === 'failed';
  return (
    <View style={[styles.row, styles.rowMine]}>
      <Pressable onPress={failed ? onRetry : undefined} onLongPress={failed ? onDiscard : undefined} disabled={!failed}
        accessibilityRole={failed ? 'button' : undefined} accessibilityHint={failed ? t('chat.retryHint') : undefined}
        style={[styles.column, styles.columnMine, { opacity: failed ? 1 : 0.65 }]}>
        <View style={[styles.bubble, pending.photo ? styles.bubblePhoto : null, { backgroundColor: colors.brand, borderBottomRightRadius: 6 }]}>
          {pending.photo ? (
            <PhotoWithCaption caption={pending.body} ink={colors.onBrand}>
              <Image source={{ uri: pending.photo.uri }} style={[styles.photo, { aspectRatio: photoRatio(pending.photo.width, pending.photo.height) }]}
                contentFit="cover" accessibilityIgnoresInvertColors />
            </PhotoWithCaption>
          ) : <Text color={colors.onBrand}>{pending.body}</Text>}
        </View>
        <Text variant="caption" color={failed ? colors.danger : colors.textMuted}>{failed ? t('chat.notSent') : t('chat.sending')}</Text>
      </Pressable>
    </View>
  );
}

/** A photo's shape in a bubble: its own, kept between tall (3:5) and wide (16:9) so one photo
 * never fills the screen; full screen shows all of it. */
export function photoRatio(width: number | null | undefined, height: number | null | undefined): number {
  const ratio = width && height ? width / height : 4 / 5;
  return Math.min(Math.max(ratio, 3 / 5), 16 / 9);
}

/** A photo with its caption under it, inside the bubble and wrapped to the photo's width. */
function PhotoWithCaption({ caption, ink, children }: { caption?: string | null; ink: string; children: ReactNode }) {
  return (
    <View style={styles.photoColumn}>
      {children}
      {caption ? <Text color={ink} selectable style={styles.caption}>{caption}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  textCenter: { textAlign: 'center' },
  italic: { fontStyle: 'italic' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 60, borderBottomWidth: StyleSheet.hairlineWidth },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center' },
  notice: { borderRadius: 18, padding: 12, gap: 6 },
  answers: { flexDirection: 'row', gap: 8, marginTop: 4 },
  dayWrap: { alignItems: 'center', paddingVertical: 8 },
  day: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 3, overflow: 'hidden' },
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6, transform: [{ scaleY: -1 }] },
  row: { flexDirection: 'row', paddingVertical: 3 },
  rowMine: { justifyContent: 'flex-end' },
  column: { maxWidth: '80%', gap: 3, alignItems: 'flex-start' },
  columnMine: { alignItems: 'flex-end' },
  bubble: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 9 },
  bubblePhoto: { padding: 4 },
  photo: { width: PHOTO_WIDTH, borderRadius: 14 },
  photoColumn: { width: PHOTO_WIDTH },
  // Not styles.center: its flex: 1 stretched the box over the whole chat (owner's screenshot, 2026-11-18).
  photoWaiting: { alignItems: 'center', justifyContent: 'center', gap: 6 },
  caption: { paddingHorizontal: 8, paddingTop: 6, paddingBottom: 3 },
  card: { flexDirection: 'row', gap: 8, alignItems: 'center', borderRadius: 12, padding: 6, width: 230 },
  cardThumb: { width: 48, height: 48, borderRadius: squircle(48) },
  storyRef: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  storyThumb: { width: 32, height: 48, borderRadius: 8 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4 },
  composerWrap: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 8, gap: 8 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  attachment: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 16, padding: 6 },
  attachmentThumb: { width: 56, height: 56, borderRadius: 12 },
  input: { flex: 1, minHeight: 42, maxHeight: 120, borderRadius: 21, borderWidth: 1, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10, fontSize: 15 },
  sendBubble: { alignItems: 'center', justifyContent: 'center' },
});
