// Seller applications (App Flow §16.11; BR-SH-02/03, Kidili K6a): Pending (oldest first, so nobody
// waits longest), Approved and Rejected. Each row says who applied and how much to trust the
// account at a glance — its age (amber when under 30 days) and the reports against it (red when
// more than one) — and opens the application, where the decision is made.
import { useState } from 'react';
import { Link } from 'react-router';
import {
  APPLICATION_STATES, type ApplicationState, categoryLabel, isNewAccount, NEW_ACCOUNT_DAYS, useSellerApplications,
} from '@/api/sellers';
import { Avatar } from '@/components/Avatar';
import { ErrorBanner } from '@/components/ErrorBanner';
import { PageHeader } from '@/components/PageHeader';
import { SkeletonRows } from '@/components/SkeletonRows';
import { StatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { LinkRow, Table, Td, Th } from '@/components/ui/table';
import { ageSince, count, shortDate } from '@/lib/format';
import { statusLabel } from '@/lib/status';
import { cn } from '@/lib/utils';

const COLUMNS = 7;

const EMPTY: Record<ApplicationState, string> = {
  PENDING: 'No applications are waiting.',
  APPROVED: 'No seller has been approved yet.',
  REJECTED: 'No application has been rejected.',
};

export default function SellerApplications() {
  const [state, setState] = useState<ApplicationState>('PENDING');
  const applications = useSellerApplications(state);
  const rows = applications.data ?? [];
  // A decided application also says when it was decided.
  const columns = state === 'PENDING' ? COLUMNS : COLUMNS + 1;

  return (
    <section>
      <PageHeader
        title="Seller applications"
        description="People asking to sell in Shops. Check the name on the ID against the payout number before approving; a rejection's reason is sent to the applicant."
        actions={
          <div role="group" aria-label="Applications" className="flex gap-0.5 rounded-full border bg-card p-1 shadow-card">
            {APPLICATION_STATES.map((option) => (
              <Button key={option} size="sm" variant={option === state ? 'default' : 'ghost'} aria-pressed={option === state}
                onClick={() => setState(option)}>
                {statusLabel(option)}
              </Button>
            ))}
          </div>
        }
      />

      {applications.isError && <ErrorBanner error={applications.error} onRetry={() => void applications.refetch()} />}

      <Table className="mt-4">
        <thead>
          <tr>
            <Th>Applicant</Th><Th>Shop</Th><Th>Category</Th><Th>Region</Th><Th>Account age</Th><Th>Reports</Th><Th>Applied</Th>
            {state !== 'PENDING' && <Th>{state === 'APPROVED' ? 'Approved' : 'Rejected'}</Th>}
          </tr>
        </thead>
        <tbody>
          {applications.isPending && <SkeletonRows columns={columns} />}
          {!applications.isPending && !rows.length && (
            <tr><Td colSpan={columns} className="py-12 text-center text-muted-foreground">{EMPTY[state]}</Td></tr>
          )}
          {rows.map((row) => {
            const young = isNewAccount(row.accountCreatedAt);
            return (
              <LinkRow key={row.applicationId} to={`/seller-applications/${row.applicationId}`}>
                <Td>
                  <div className="flex items-center gap-2.5">
                    <Avatar src={row.avatarUrl} name={row.displayName || row.username} />
                    <div className="min-w-0">
                      <Link to={`/users/${row.userId}`} className="font-semibold underline-offset-4 hover:text-primary hover:underline">@{row.username}</Link>
                      {row.displayName && <p className="text-muted-foreground">{row.displayName}</p>}
                    </div>
                    {row.userStatus !== 'ACTIVE' && <StatusBadge status={row.userStatus} />}
                  </div>
                </Td>
                <Td>
                  <Link to={`/seller-applications/${row.applicationId}`} className="font-display font-bold text-primary underline-offset-4 hover:underline">
                    {row.shopName}
                  </Link>
                  {row.suspended && <StatusBadge className="ml-2" status="SUSPENDED" />}
                </Td>
                <Td>{categoryLabel(row.category)}</Td>
                <Td>{row.region}</Td>
                <Td className={cn('whitespace-nowrap', young && 'font-medium text-warning')}
                  title={young ? `Under ${NEW_ACCOUNT_DAYS} days old` : undefined}>
                  {ageSince(row.accountCreatedAt)}{young && <span className="sr-only"> (new account)</span>}
                </Td>
                <Td className={cn('tabular-nums', row.reportsAgainst > 1 && 'font-medium text-destructive')}>
                  {row.reportsAgainst > 0 ? count(row.reportsAgainst) : <span className="text-muted-foreground">—</span>}
                </Td>
                <Td className="whitespace-nowrap text-muted-foreground">{ageSince(row.createdAt)} ago</Td>
                {state !== 'PENDING' && (
                  <Td className="whitespace-nowrap text-muted-foreground">{row.reviewedAt ? shortDate(row.reviewedAt) : '—'}</Td>
                )}
              </LinkRow>
            );
          })}
        </tbody>
      </Table>

      {applications.hasNextPage && (
        <Button className="mt-4" variant="outline" disabled={applications.isFetchingNextPage} onClick={() => void applications.fetchNextPage()}>
          {applications.isFetchingNextPage ? 'Loading…' : 'Load more'}
        </Button>
      )}
    </section>
  );
}
