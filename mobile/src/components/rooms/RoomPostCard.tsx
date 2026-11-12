// One post in an Udaku room (App Flow §16.6 steps 2–5; BR-UD-02/04/05/08), in Baraza: a white card
// with what the host wrote, their photos or video (the post's own media component), or a poll; the
// reactions people chose as chips with counts, yours filled, and + to pick one of the six; views
// and time. Tapping your own reaction again removes it. Only members react and vote; anyone else
// sees the counts. A poll shows its options to tap, then bars and percentages once you voted. ⋯:
// Delete (the host), Report (everyone else). The host also sees a post still being processed, one
// that failed, and one Kidili hid, with the reason.
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { errorMessage } from '@/api/errors';
import { deleteRoomPost, react, REACTION_EMOJI, ROOM_REACTIONS, type Room, type RoomPost, type RoomReaction, vote } from '@/api/rooms';
import { formatCount } from '@/i18n/format';
import { formatTime } from '@/i18n/time';
import { openReport } from '@/safety/report';
import { useTheme } from '@/theme/ThemeProvider';
import { maxFontScale, touchTarget } from '@/theme/tokens';
import { Icon } from '../Icon';
import { PostMedia } from '../PostMedia';
import { type SheetAction, showActions } from '../Sheet';
import { Text } from '../Text';
import { showToast } from '../Toast';

export function RoomPostCard({ room, post, onPhoto }: { room: Room; post: RoomPost; onPhoto: (index: number) => void }) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const { colors, space } = useTheme();
  const { width } = useWindowDimensions();
  const [picking, setPicking] = useState(false);
  const canReact = room.isMember && !room.closed && post.status === 'PUBLISHED';
  const cardWidth = width - space.sm * 2;

  const choose = (reaction: RoomReaction | null) => {
    setPicking(false);
    void react(queryClient, room.id, post, reaction).catch((error: unknown) => showToast(errorMessage(error, t)));
  };

  const menu = () => {
    const actions: SheetAction[] = [];
    if (room.isHost) {
      actions.push({
        label: t('feed.delete'), destructive: true,
        onPress: () => Alert.alert(t('rooms.deletePostTitle'), t('rooms.deletePostBody'), [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('feed.delete'), style: 'destructive', onPress: () => void deleteRoomPost(queryClient, room.id, post.id)
            .catch((error: unknown) => showToast(errorMessage(error, t))) },
        ]),
      });
    } else {
      actions.push({ label: t('safety.report'), destructive: true, onPress: () => openReport({ type: 'ROOM_POST', id: post.id, user: room.host }) });
    }
    showActions(actions, { cancel: t('common.cancel') });
  };

  const chosen = ROOM_REACTIONS.filter((r) => (post.reactionCounts[r] ?? 0) > 0);
  // PostMedia names each photo and video after its author ("Photo by …"): in a room that is the host.
  const media = post.media.length > 0
    ? <PostMedia post={{ id: post.id, status: post.status, media: post.media, author: room.host }} width={cardWidth - 2} onPress={onPhoto} />
    : null;

  return (
    <View testID={`room-post-${post.id}`} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      {post.status === 'HIDDEN' ? (
        <View style={[styles.notice, { backgroundColor: colors.surfaceMuted }]}>
          <Icon name="lock" size={14} color={colors.danger} />
          <Text variant="caption" color={colors.danger} style={styles.fill}>
            {post.hiddenReason ? t('rooms.hiddenWhy', { reason: post.hiddenReason }) : t('rooms.hidden')}
          </Text>
        </View>
      ) : post.status !== 'PUBLISHED' && post.media.length === 0 ? (
        <Text variant="caption" muted style={{ padding: space.sm }}>{post.status === 'FAILED' ? t('create.failed') : t('create.processing')}</Text>
      ) : null}
      {media}
      {post.body && post.kind !== 'POLL' ? <Text selectable style={{ padding: space.sm, paddingBottom: 0 }}>{post.body}</Text> : null}
      {post.kind === 'POLL' && post.poll ? (
        <Poll question={post.body ?? ''} poll={post.poll} canVote={canReact} isHost={room.isHost}
          onVote={(optionId) => void vote(queryClient, room.id, post, optionId).catch((error: unknown) => showToast(errorMessage(error, t)))} />
      ) : null}

      <View style={[styles.footer, { padding: space.sm }]}>
        <View style={styles.chips}>
          {chosen.map((r) => {
            const mine = post.myReaction === r;
            return (
              <Pressable key={r} onPress={() => canReact && choose(mine ? null : r)} disabled={!canReact} accessibilityRole="button"
                accessibilityState={{ selected: mine }}
                accessibilityLabel={t('rooms.reactionCount', { reaction: t(`rooms.reactions.${r}`), count: post.reactionCounts[r] ?? 0 })}
                style={[styles.chip, mine ? { backgroundColor: colors.brandSoft, borderColor: colors.brand } : { borderColor: colors.border }]}>
                <Text maxFontSizeMultiplier={maxFontScale.compact}>{REACTION_EMOJI[r]}</Text>
                <Text variant="chip" color={mine ? colors.brand : colors.text} maxFontSizeMultiplier={maxFontScale.compact}>
                  {formatCount(post.reactionCounts[r] ?? 0, i18n.language)}
                </Text>
              </Pressable>
            );
          })}
          {canReact ? (
            <Pressable onPress={() => setPicking((p) => !p)} accessibilityRole="button" accessibilityLabel={t('rooms.addReaction')}
              accessibilityState={{ expanded: picking }} style={[styles.chip, { borderColor: colors.border }]}>
              <Icon name="plus" size={14} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
        <View style={styles.meta}>
          <Icon name="eye" size={13} color={colors.textMuted} />
          <Text variant="caption" muted>{formatCount(post.viewCount, i18n.language)}</Text>
          <Text variant="caption" muted>· {formatTime(post.createdAt, i18n.language)}</Text>
          <Pressable onPress={menu} accessibilityRole="button" accessibilityLabel={t('rooms.postOptions')} hitSlop={8}>
            <Icon name="more" size={18} color={colors.textMuted} />
          </Pressable>
        </View>
      </View>
      {picking ? (
        <View testID="reaction-picker" style={[styles.picker, { borderTopColor: colors.border }]}>
          {ROOM_REACTIONS.map((r) => (
            <Pressable key={r} onPress={() => choose(post.myReaction === r ? null : r)} accessibilityRole="button"
              accessibilityLabel={t(`rooms.reactions.${r}`)} accessibilityState={{ selected: post.myReaction === r }}
              style={[styles.pick, post.myReaction === r && { backgroundColor: colors.brandSoft }]}>
              <Text style={styles.emoji} maxFontSizeMultiplier={maxFontScale.compact}>{REACTION_EMOJI[r]}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Poll({ question, poll, canVote, isHost, onVote }: {
  question: string; poll: NonNullable<RoomPost['poll']>; canVote: boolean; isHost: boolean; onVote: (optionId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors, space } = useTheme();
  const results = poll.voteCount !== null && poll.voteCount !== undefined;
  const total = poll.voteCount ?? 0;
  return (
    <View testID="room-poll" style={{ padding: space.sm, gap: 8 }}>
      <Text variant="bodyStrong">{question}</Text>
      {poll.options.map((o) => {
        const share = results && total > 0 ? Math.round(((o.voteCount ?? 0) / total) * 100) : 0;
        const mine = poll.myOptionId === o.id;
        if (!results) {
          return (
            <Pressable key={o.id} onPress={() => onVote(o.id)} disabled={!canVote} accessibilityRole="button"
              accessibilityLabel={t('rooms.voteFor', { option: o.label })}
              style={[styles.option, { borderColor: colors.brand, opacity: canVote ? 1 : 0.6 }]}>
              <Text color={colors.brand} variant="bodyStrong">{o.label}</Text>
            </Pressable>
          );
        }
        return (
          <View key={o.id} accessible accessibilityLabel={t('rooms.optionResult', { option: o.label, percent: share })}
            style={[styles.option, styles.result, { borderColor: mine ? colors.brand : colors.border }]}>
            <View style={[StyleSheet.absoluteFill, styles.bar, { width: `${share}%`, backgroundColor: mine ? colors.brandSoft : colors.surfaceMuted }]} />
            <View style={[styles.fill, styles.optionLabel]}>
              <Text variant={mine ? 'bodyStrong' : 'body'} style={styles.shrink}>{o.label}</Text>
              {mine ? <Icon name="check" size={16} color={colors.brand} strokeWidth={2.5} testID="poll-my-vote" /> : null}
            </View>
            <Text variant="bodyStrong">{share}%</Text>
          </View>
        );
      })}
      <Text variant="caption" muted>
        {results ? t('rooms.votes', { count: total, formatted: formatCount(total, i18n.language) })
          : isHost ? t('rooms.votes', { count: 0, formatted: '0' }) : canVote ? t('rooms.voteToSee') : t('rooms.joinToVote')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  optionLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  card: { borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 10 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chips: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 14, borderWidth: 1, paddingHorizontal: 8, minHeight: 30 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  picker: { flexDirection: 'row', justifyContent: 'space-around', borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 4 },
  pick: { width: touchTarget, height: touchTarget, borderRadius: touchTarget / 2, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 24, lineHeight: 30 },
  option: { borderWidth: 1.5, borderRadius: 14, minHeight: touchTarget, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  result: { flexDirection: 'row', overflow: 'hidden', gap: 8 },
  bar: { borderRadius: 12 },
});
