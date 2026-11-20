// The users list (Plan 4.5, App Flow §15.5): search by username, display name or email, filtered
// by status.
//
// An admin lands here from the dashboard's "suspended users" tile or to look someone up by name,
// so the search box has the focus-worthy position and the accounts with open reports against them
// carry that count: it is the column that decides whether this account needs attention. The email
// and the day they joined are in the row too, so an account can be told apart without opening it.
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  DEFAULT_USER_FILTERS, type UserFilters, USER_STATUSES, useDebounced, useUsers,
} from '@/api/users';
import { Avatar } from '@/components/Avatar';
import { ErrorBanner } from '@/components/ErrorBanner';
import { FilterBar, FilterField } from '@/components/FilterBar';
import { PageHeader } from '@/components/PageHeader';
import { SkeletonRows } from '@/components/SkeletonRows';
import { StatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { LinkRow, Table, Td, Th } from '@/components/ui/table';
import { ageSince, count, shortDate } from '@/lib/format';
import { statusLabel } from '@/lib/status';

const COLUMNS = 8;

export default function Users() {
  const [typed, setTyped] = useState(DEFAULT_USER_FILTERS.q);
  const [status, setStatus] = useState<UserFilters['status']>(DEFAULT_USER_FILTERS.status);
  const q = useDebounced(typed.trim());
  const users = useUsers({ q, status });
  const rows = users.data ?? [];

  return (
    <section>
      <PageHeader
        title="Users"
        description="Everyone who has an account. Search by username, display name or email."
      />

      <FilterBar>
        <FilterField id="user-search" label="Search" grow>
          <Input
            id="user-search"
            type="search"
            value={typed}
            placeholder="Username, name or email"
            onChange={(event) => setTyped(event.target.value)}
          />
        </FilterField>
        <FilterField id="user-status" label="Status">
          <Select
            id="user-status"
            value={status}
            onChange={(event) => setStatus(event.target.value as UserFilters['status'])}
          >
            <option value="ANY">Any</option>
            {USER_STATUSES.map((option) => (
              <option key={option} value={option}>{statusLabel(option)}</option>
            ))}
          </Select>
        </FilterField>
      </FilterBar>

      {users.isError && <ErrorBanner error={users.error} onRetry={() => void users.refetch()} />}

      <Table className="mt-4">
        <thead>
          <tr>
            <Th>Account</Th>
            <Th>Email</Th>
            <Th>Status</Th>
            <Th>Posts</Th>
            <Th>Followers</Th>
            <Th>Open reports</Th>
            <Th>Joined</Th>
            <Th>Last active</Th>
          </tr>
        </thead>
        <tbody>
          {users.isPending && <SkeletonRows columns={COLUMNS} />}

          {!users.isPending && !rows.length && (
            <tr>
              <Td colSpan={COLUMNS} className="py-12 text-center text-muted-foreground">
                {q ? `No account matches “${q}”.` : 'No accounts yet.'}
              </Td>
            </tr>
          )}

          {rows.map((user) => (
            <LinkRow key={user.userId} to={`/users/${user.userId}`}>
              <Td>
                <div className="flex items-center gap-2.5">
                  <Avatar src={user.avatarUrl} name={user.displayName || user.username} />
                  <div className="min-w-0">
                    <Link
                      to={`/users/${user.userId}`}
                      className="font-display font-bold text-foreground underline-offset-4 hover:text-primary hover:underline"
                    >
                      @{user.username}
                    </Link>
                    {user.displayName && <p className="truncate text-muted-foreground">{user.displayName}</p>}
                  </div>
                </div>
              </Td>
              <Td className="max-w-64 truncate text-muted-foreground" title={user.email}>{user.email}</Td>
              <Td><StatusBadge status={user.status} /></Td>
              <Numeric>{count(user.postCount)}</Numeric>
              <Numeric>{count(user.followerCount)}</Numeric>
              <Numeric>
                {user.openReports > 0
                  ? <span className="font-bold text-destructive">{count(user.openReports)}</span>
                  : <span className="text-muted-foreground">—</span>}
              </Numeric>
              <Td className="whitespace-nowrap text-muted-foreground">{shortDate(user.createdAt)}</Td>
              <Td className="whitespace-nowrap text-muted-foreground">
                {user.lastActiveAt ? `${ageSince(user.lastActiveAt)} ago` : 'never'}
              </Td>
            </LinkRow>
          ))}
        </tbody>
      </Table>

      {users.hasNextPage && (
        <Button
          className="mt-4"
          variant="outline"
          disabled={users.isFetchingNextPage}
          onClick={() => void users.fetchNextPage()}
        >
          {users.isFetchingNextPage ? 'Loading…' : 'Load more'}
        </Button>
      )}
    </section>
  );
}

function Numeric({ children }: { children: ReactNode }) {
  return <Td className="tabular-nums">{children}</Td>;
}
