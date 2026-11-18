// One seller application (App Flow §16.11; BR-SH-02/03, NFR-11, Kidili K6a, K6a.2): the shop, where
// payouts would go, the Lipa merchant account the applicant signed in to (code, name, TIN), the name on the ID with the NIDA number masked to its last four digits, and the ID photo
// hidden until Show ID photo — a 5-minute link, and an audit-log row for every look. The applicant's
// account (age, posts, followers, reports) and their earlier applications sit beside it.
// A pending application is approved (the applicant is told) or rejected with a reason the applicant
// reads (their NIDA number and ID photo are deleted). An approved seller can be suspended from
// selling — their products are hidden, open orders continue — and reinstated.
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { errorMessage } from '@/api/errors';
import { type ModerationActionName, useModerationAction } from '@/api/moderation';
import {
  categoryLabel, type EarlierApplication, isNewAccount, networkLabel, useSellerApplication, useShowIdPhoto,
} from '@/api/sellers';
import { ErrorBanner } from '@/components/ErrorBanner';
import { NoteDialog } from '@/components/NoteDialog';
import { StatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ageSince, count } from '@/lib/format';
import { when } from '@/lib/moderation-labels';
import { showToast } from '@/lib/toast';
import { cn } from '@/lib/utils';
import { BackLink } from '@/components/BackLink';

interface Pending {
  action: ModerationActionName;
  id: string;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  done: string;
}

export default function SellerApplication() {
  const { id = '' } = useParams();
  const application = useSellerApplication(id);
  const [pending, setPending] = useState<Pending | null>(null);
  const data = application.data;

  if (application.isPending) return <p className="text-muted-foreground">Loading the application…</p>;
  if (application.isError || !data) return <ErrorBanner error={application.error} onRetry={() => void application.refetch()} />;

  const earlier = (data.earlier ?? []) as unknown as EarlierApplication[];
  const suspended = !!data.sellerSuspendedAt;
  const young = isNewAccount(data.accountCreatedAt);

  return (
    <section>
      <BackLink to="/seller-applications">Back to seller applications</BackLink>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">{data.shopName}</h1>
        <StatusBadge status={data.status} />
        {suspended && <StatusBadge status="SUSPENDED" />}
      </div>
      <p className="text-muted-foreground">
        Applied {when(data.createdAt)}
        {data.reviewedAt && ` · ${data.status === 'APPROVED' ? 'approved' : 'rejected'} ${when(data.reviewedAt)}${data.reviewedByName ? ` by ${data.reviewedByName}` : ''}`}
      </p>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card className="p-4">
            <h2 className="font-semibold">Shop</h2>
            <dl className="mt-2 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1">
              <Term label="Category">{categoryLabel(data.category)}</Term>
              <Term label="Region">{data.region}</Term>
              <Term label="What they sell">{data.about ? <span className="whitespace-pre-wrap">{data.about}</span> : <span className="text-muted-foreground">Not given</span>}</Term>
              <Term label="Payouts to">{networkLabel(data.payoutNetwork)} · <span className="tabular-nums">{data.payoutMsisdn}</span></Term>
            </dl>
            {data.reason && <p className="mt-3">The applicant was told: “{data.reason}”</p>}
            {suspended && (
              <p className="mt-3">Suspended from selling {when(data.sellerSuspendedAt!)}{data.sellerSuspendedReason ? `: “${data.sellerSuspendedReason}”` : ''}</p>
            )}
          </Card>

          <Card className="p-4">
            <h2 className="font-semibold">Lipa merchant</h2>
            {data.lipaCode ? (
              <>
                <p className="mt-1 text-muted-foreground">
                  The applicant signed in to this Lipa account {when(data.lipaVerifiedAt!)}. The name and NIDA number below came from it when Lipa had them.
                </p>
                <dl className="mt-2 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1">
                  <Term label="Lipa code"><span className="tabular-nums">{data.lipaCode}</span></Term>
                  <Term label="Name on Lipa">{data.lipaName ?? <span className="text-muted-foreground">Not given</span>}</Term>
                  <Term label="TIN">
                    {data.lipaTin ? <span className="tabular-nums">{data.lipaTin}</span>
                      : <span className="text-muted-foreground">{data.status === 'REJECTED' ? 'Deleted' : 'Not given'}</span>}
                  </Term>
                </dl>
              </>
            ) : <p className="mt-1 text-muted-foreground">Sent before Apply to sell asked for a Lipa account.</p>}
          </Card>

          <Card className="p-4">
            <h2 className="font-semibold">Identity</h2>
            <p className="mt-1 text-muted-foreground">The payout number must be in the same name as the ID.</p>
            <dl className="mt-2 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1">
              <Term label="Name on the ID">{data.legalName}</Term>
              <Term label="NIDA number">
                {data.nidaLast4 ? <span className="tabular-nums">•••• •••• •••• •••• {data.nidaLast4}</span> : <span className="text-muted-foreground">Deleted</span>}
              </Term>
            </dl>
            <IdPhoto applicationId={data.applicationId} has={data.hasIdPhoto} />
          </Card>

          {!!earlier.length && (
            <Card className="p-4">
              <h2 className="font-semibold">Earlier applications</h2>
              <ul className="mt-2 space-y-1">
                {earlier.map((e) => (
                  <li key={e.applicationId}>
                    <Link className="text-primary underline-offset-4 hover:underline" to={`/seller-applications/${e.applicationId}`}>{e.shopName}</Link>
                    <StatusBadge className="ml-2" status={e.status} />
                    <span className="text-muted-foreground"> · {when(e.createdAt)}{e.reason ? ` · “${e.reason}”` : ''}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card className="p-4">
            <h2 className="font-semibold">Applicant</h2>
            <div className="mt-2 flex items-center gap-2">
              {data.avatarUrl
                ? <img src={data.avatarUrl} alt="" className="size-9 rounded-full object-cover" />
                : <span className="size-9 rounded-full bg-secondary" aria-hidden="true" />}
              <div>
                <Link className="text-primary underline-offset-4 hover:underline" to={`/users/${data.userId}`}>@{data.username}</Link>
                {data.displayName && <p className="text-muted-foreground">{data.displayName}</p>}
              </div>
              {data.userStatus !== 'ACTIVE' && <StatusBadge status={data.userStatus} />}
            </div>
            <p className="mt-2 tabular-nums">
              <span className={cn(young && 'font-medium text-warning')}>Account {ageSince(data.accountCreatedAt)} old{young && ' (new)'}</span>
              {' · '}{count(data.postCount)} posts · {count(data.followerCount)} followers · {' '}
              <span className={cn(data.reportsAgainst > 1 && 'font-medium text-destructive')}>{count(data.reportsAgainst)} reports against</span>
            </p>
          </Card>

          <Card className="h-fit p-4">
            <h2 className="font-semibold">Actions</h2>
            {data.status === 'PENDING' && (
              <div className="mt-3 flex flex-col gap-2">
                <Button onClick={() => setPending({
                  action: 'approveSeller', id, title: 'Approve this seller?',
                  description: `@${data.username} can list products in Shops as “${data.shopName}” and is told by a notification.`,
                  confirmLabel: 'Approve', done: 'Seller approved',
                })}>Approve seller</Button>
                <Button variant="destructive" onClick={() => setPending({
                  action: 'rejectSeller', id, title: 'Reject this application?',
                  description: 'The applicant reads your note as the reason, so write it to them. Their NIDA number and ID photo are deleted; they can apply again.',
                  confirmLabel: 'Reject', destructive: true, done: 'Application rejected',
                })}>Reject</Button>
              </div>
            )}
            {data.status === 'APPROVED' && (
              <div className="mt-3 flex flex-col gap-2">
                <Button variant={suspended ? 'outline' : 'destructive'} onClick={() => setPending(suspended ? {
                  action: 'reinstateSeller', id: data.userId, title: 'Let this seller sell again?',
                  description: 'Their products show in Shops again.', confirmLabel: 'Reinstate', done: 'Seller reinstated',
                } : {
                  action: 'suspendSeller', id: data.userId, title: 'Suspend this seller?',
                  description: 'Their products are hidden from Shops; orders already placed go on. The seller sees your note as the reason.',
                  confirmLabel: 'Suspend', destructive: true, done: 'Seller suspended',
                })}>
                  {suspended ? 'Let them sell again' : 'Suspend from selling'}
                </Button>
              </div>
            )}
            {data.status === 'REJECTED' && <p className="mt-2 text-muted-foreground">Rejected; nothing left to decide. The applicant can apply again.</p>}
          </Card>
        </div>
      </div>

      {pending && <ActionDialog key={`${pending.action}-${pending.id}`} pending={pending} onClose={() => setPending(null)}
        onDone={() => { setPending(null); showToast(pending.done); }} />}
    </section>
  );
}

function Term({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

/** Hidden until asked for; every Show is a fresh 5-minute link and a row in the audit log. */
function IdPhoto({ applicationId, has }: { applicationId: string; has: boolean }) {
  const show = useShowIdPhoto(applicationId);
  if (!has) return <p className="mt-3 text-muted-foreground">No ID photo: it is deleted when an application is rejected.</p>;
  const url = show.data?.url;
  return (
    <div className="mt-3">
      {url ? (
        <a href={url} target="_blank" rel="noreferrer" className="block w-fit">
          <img src={url} alt="The applicant’s ID" className="max-h-[360px] rounded-md border object-contain" />
        </a>
      ) : (
        <Button variant="outline" disabled={show.isPending} onClick={() => show.mutate()}>
          {show.isPending ? 'Loading…' : 'Show ID photo'}
        </Button>
      )}
      <p className="mt-1 text-muted-foreground">
        {show.data && !url ? 'The photo is still being processed. Try again in a minute.' : 'Each look is written to the audit log with your name. The link works for 5 minutes.'}
      </p>
      {show.isError && <p role="alert" className="mt-1 text-destructive">{errorMessage(show.error)}</p>}
    </div>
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
