// One Udaku room as a moderator sees it (App Flow §16.11; BR-UD-09/11, Kidili K4.5): the host, the
// latest 50 posts in any state — photos blurred until asked for, polls with their votes — the open
// reports on the room or its posts, and what has been done to it. Hide or restore a post; close or
// reopen the room (its host is shown the note as the reason, which is how they are told why); give
// or remove the verified mark. Reached from the rooms list, a report, or the audit log.
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { type ModerationActionName, useModerationAction } from '@/api/moderation';
import { reasonLabel, targetLabel } from '@/api/reports';
import { roomState, topicLabel, useRoom, type RoomPost } from '@/api/rooms';
import { BlurredMedia } from '@/components/BlurredMedia';
import { ErrorBanner } from '@/components/ErrorBanner';
import { ModerationList } from '@/components/ModerationList';
import { NoteDialog } from '@/components/NoteDialog';
import { StatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ageSince, count } from '@/lib/format';
import { when } from '@/lib/moderation-labels';
import { showToast } from '@/lib/toast';
import { BackLink } from '@/components/BackLink';
import { BadgeCheck } from 'lucide-react';

interface Pending {
  action: ModerationActionName;
  id: string;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  done: string;
}

interface MediaItem { kind?: string; feedUrl?: string | null; thumbUrl?: string | null; posterUrl?: string | null; videoUrl?: string | null }
interface PollView { voteCount?: number | null; options?: { id: string; label: string; voteCount?: number | null }[] }
interface OpenReport { reportId: string; targetType: string; reason: string; roomPostId?: string | null; reporterUsername?: string; createdAt: string }

export default function Room() {
  const { id = '' } = useParams();
  const room = useRoom(id);
  const [pending, setPending] = useState<Pending | null>(null);
  const data = room.data;

  if (room.isPending) return <p className="text-muted-foreground">Loading the room…</p>;
  if (room.isError || !data) return <ErrorBanner error={room.error} onRetry={() => void room.refetch()} />;

  const state = roomState(data);
  const reports = (data.openReports ?? []) as unknown as OpenReport[];

  return (
    <section>
      <BackLink to="/rooms">Back to rooms</BackLink>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        {data.avatarUrl
          ? <img src={data.avatarUrl} alt="" className="size-12 rounded-lg object-cover" />
          : <span className="size-12 rounded-lg bg-secondary" aria-hidden="true" />}
        <div>
          <h1 className="text-xl font-semibold">{data.name}{data.isVerified && <>{' '}<span className="ml-1 inline-flex items-center gap-1 align-middle text-sm font-medium text-success"><BadgeCheck aria-hidden className="size-4" />verified</span></>}</h1>
          <p className="text-muted-foreground">
            {topicLabel(data.topic)} · {data.isListed ? 'listed in Rooms to join' : 'unlisted: opened by link only'} · hosted by{' '}
            <Link className="text-primary underline-offset-4 hover:underline" to={`/users/${data.hostId}`}>@{data.hostUsername}</Link>
            {data.hostStatus !== 'ACTIVE' && <StatusBadge className="ml-2" status={data.hostStatus} />}
          </p>
        </div>
        {state !== 'OPEN' && <StatusBadge status={state} />}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card className="p-4">
            {data.about && <p className="whitespace-pre-wrap">{data.about}</p>}
            <p className="mt-2 text-muted-foreground tabular-nums">
              {count(data.memberCount)} members · {count(data.postCount)} posts · started {when(data.createdAt)}
              {data.closedAt && ` · closed ${when(data.closedAt)}`}
              {data.deletedAt && ` · deleted by the host ${when(data.deletedAt)}`}
            </p>
            {data.closedReason && <p className="mt-1">The host is told: “{data.closedReason}”</p>}
          </Card>

          {!!reports.length && (
            <Card className="p-4">
              <h2 className="font-semibold">Open reports</h2>
              <ul className="mt-2 space-y-1">
                {reports.map((r) => (
                  <li key={r.reportId}>
                    <Link className="text-primary underline-offset-4 hover:underline" to={`/reports/${r.reportId}`}>
                      {targetLabel(r.targetType)} reported for {reasonLabel(r.reason).toLowerCase()}
                    </Link>
                    <span className="text-muted-foreground"> · {ageSince(r.createdAt)} ago{r.reporterUsername ? ` by @${r.reporterUsername}` : ''}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card className="p-4">
            <h2 className="font-semibold">Posts</h2>
            {data.posts.length === 0 && <p className="mt-2 text-muted-foreground">The host has not posted yet.</p>}
            <ol className="mt-3 space-y-4">
              {data.posts.map((post) => (
                <PostRow key={post.roomPostId} post={post} reported={reports.some((r) => r.roomPostId === post.roomPostId)}
                  onPick={setPending} />
              ))}
            </ol>
          </Card>

          <Card className="p-4">
            <h2 className="font-semibold">Moderation history</h2>
            {data.moderationHistory?.length
              ? <ModerationList entries={data.moderationHistory} />
              : <p className="mt-2 text-muted-foreground">Nothing has been done to this room.</p>}
          </Card>
        </div>

        <Card className="h-fit p-4">
          <h2 className="font-semibold">Actions</h2>
          {state === 'DELETED' ? (
            <p className="mt-2 text-muted-foreground">The host deleted this room; there is nothing left to act on.</p>
          ) : (
            <div className="mt-3 flex flex-col gap-2">
              <Button
                variant={state === 'CLOSED' ? 'outline' : 'destructive'}
                onClick={() => setPending(state === 'CLOSED' ? {
                  action: 'reopenRoom', id, title: 'Reopen this room?',
                  description: 'Its posts come back and people can join again.', confirmLabel: 'Reopen', done: 'Room reopened',
                } : {
                  action: 'closeRoom', id, title: 'Close this room?',
                  description: 'Its posts disappear and nobody can join. Members see that it was closed for breaking the rules; the host also sees your note as the reason.',
                  confirmLabel: 'Close room', destructive: true, done: 'Room closed',
                })}
              >
                {state === 'CLOSED' ? 'Reopen the room' : 'Close the room'}
              </Button>
              <Button
                variant="outline"
                onClick={() => setPending(data.isVerified ? {
                  action: 'unverifyRoom', id, title: 'Remove the verified mark?',
                  description: 'The room no longer shows the verified mark in the app.', confirmLabel: 'Remove mark', done: 'Verified mark removed',
                } : {
                  action: 'verifyRoom', id, title: 'Verify this room?',
                  description: 'The room shows a verified mark in the app (BR-UD-11). Nobody can ask for it; only an admin gives it.',
                  confirmLabel: 'Verify', done: 'Room verified',
                })}
              >
                {data.isVerified ? 'Remove the verified mark' : 'Verify the room'}
              </Button>
            </div>
          )}
        </Card>
      </div>

      {pending && <ActionDialog key={`${pending.action}-${pending.id}`} pending={pending} onClose={() => setPending(null)}
        onDone={() => { setPending(null); showToast(pending.done); }} />}
    </section>
  );
}

function PostRow({ post, reported, onPick }: { post: RoomPost; reported: boolean; onPick: (pending: Pending) => void }) {
  const media = (post.media ?? []) as unknown as MediaItem[];
  const poll = post.poll as unknown as PollView | null;
  const hidden = post.status === 'HIDDEN';
  const canModerate = post.status === 'PUBLISHED' || hidden;
  return (
    <li className="rounded-md border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={post.status} />
        {reported && <span className="text-sm font-medium text-warning">Reported</span>}
        <span className="text-muted-foreground tabular-nums">
          {when(post.createdAt)} · {count(post.reactionCount)} reactions · {count(post.viewCount)} views
        </span>
      </div>
      {media.map((item, i) => (
        <BlurredMedia key={i} className="mt-2 max-h-[320px]"
          src={(item.kind === 'VIDEO' ? item.posterUrl : item.feedUrl) ?? item.thumbUrl ?? ''}
          videoSrc={item.kind === 'VIDEO' ? item.videoUrl : null}
          alt={item.kind === 'VIDEO' ? 'The room post’s video' : 'The room post’s photo'} />
      ))}
      {post.body && <p className={`mt-2 whitespace-pre-wrap ${post.kind === 'POLL' ? 'font-medium' : ''}`}>{post.body}</p>}
      {poll?.options && (
        <ul className="mt-1 text-muted-foreground" aria-label="Poll results">
          {poll.options.map((o) => <li key={o.id}>{o.label}: {count(o.voteCount ?? 0)}</li>)}
        </ul>
      )}
      {post.hiddenReason && <p className="mt-1 text-muted-foreground">The host is told: “{post.hiddenReason}”</p>}
      {canModerate && (
        <Button className="mt-2" size="sm" variant={hidden ? 'outline' : 'destructive'}
          onClick={() => onPick(hidden ? {
            action: 'unhideRoomPost', id: post.roomPostId, title: 'Restore this post?',
            description: 'Its room’s members see it again.', confirmLabel: 'Restore', done: 'Post restored',
          } : {
            action: 'hideRoomPost', id: post.roomPostId, title: 'Hide this post?',
            description: 'It disappears for the room’s members. The host still sees it, with your note as the reason.',
            confirmLabel: 'Hide', destructive: true, done: 'Post hidden',
          })}>
          {hidden ? 'Restore post' : 'Hide post'}
        </Button>
      )}
    </li>
  );
}

function ActionDialog({ pending, onClose, onDone }: { pending: Pending; onClose: () => void; onDone: () => void }) {
  const action = useModerationAction(pending.action, pending.id);
  return (
    <NoteDialog
      title={pending.title}
      description={pending.description}
      confirmLabel={pending.confirmLabel}
      destructive={pending.destructive}
      pending={action.isPending}
      error={action.error}
      onClose={onClose}
      onConfirm={({ note }) => action.mutate({ note }, { onSuccess: onDone })}
    />
  );
}
