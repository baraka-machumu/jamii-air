// The report queue (Plan 4.4, App Flow §15.4 step 1). The screen the portal exists for, so it is
// built to be worked through rather than browsed: Open reports, oldest first, with how long each
// has waited beside it.
//
// Each row says what was reported - the caption, comment, message or product name, and a blurred
// thumbnail when there is a picture - and what the reporter wrote, so a moderator can triage the
// queue without opening every report. The thumbnail stays blurred here: the full picture is only
// shown on the report, behind its click-to-show (Design Brief 13, moderator wellbeing).
//
// `j` / `k` move down and up the queue and Enter opens the highlighted report. That is done by
// moving focus to each row's own link rather than tracking a selected index: the browser then
// gives Enter, the focus ring and the screen-reader announcement for free, and a row stays
// reachable by Tab for an admin who does not know the shortcuts.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  CircleCheck, CircleDashed, Image, Megaphone, MessageSquare, MessagesSquare, Package, User, type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router';
import {
  DEFAULT_FILTERS, type ReportFilters, REPORT_REASONS, REPORT_STATUSES, TARGET_TYPES,
  reasonLabel, targetLabel, useReports,
} from '@/api/reports';
import { Avatar } from '@/components/Avatar';
import { ErrorBanner } from '@/components/ErrorBanner';
import { FilterBar, FilterField } from '@/components/FilterBar';
import { PageHeader } from '@/components/PageHeader';
import { SkeletonRows } from '@/components/SkeletonRows';
import { StatusBadge } from '@/components/StatusBadge';
import { statusLabel } from '@/lib/status';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { LinkRow, Table, Td, Th } from '@/components/ui/table';
import { ageSince } from '@/lib/format';

const COLUMNS = 7;

const TARGET_ICONS: Record<string, LucideIcon> = {
  POST: Image, COMMENT: MessageSquare, STORY: CircleDashed, MESSAGE: MessagesSquare, ROOM: Megaphone,
  ROOM_POST: Megaphone, PRODUCT: Package, USER: User,
};

export default function Reports() {
  const [filters, setFilters] = useState<ReportFilters>(DEFAULT_FILTERS);
  const reports = useReports(filters);

  // The API has no reason filter, so it is applied here, over the pages already loaded.
  const rows = (reports.data ?? []).filter(
    (report) => filters.reason === 'ANY' || report.reason === filters.reason,
  );

  const links = useRef<(HTMLAnchorElement | null)[]>([]);
  const move = useCallback((step: 1 | -1) => {
    const list = links.current.filter((node): node is HTMLAnchorElement => !!node);
    if (!list.length) return;
    const current = list.indexOf(document.activeElement as HTMLAnchorElement);
    // Nothing in the queue focused yet: `j` starts at the top, `k` at the bottom.
    const next = current === -1 ? (step === 1 ? 0 : list.length - 1) : current + step;
    list[Math.min(Math.max(next, 0), list.length - 1)]?.focus();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'j' && event.key !== 'k') return;
      // Never while typing in a filter, and never as part of a shortcut that means something else.
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select')) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      event.preventDefault();
      move(event.key === 'j' ? 1 : -1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [move]);

  const unfiltered = filters.status === 'OPEN' && filters.type === 'ANY' && filters.reason === 'ANY';

  return (
    <section>
      <PageHeader
        title="Reports"
        description={<>Oldest first. Press <Key>j</Key> and <Key>k</Key> to move through the queue, <Key>Enter</Key> to open one.</>}
      />

      <Filters filters={filters} onChange={setFilters} />

      {reports.isError && <ErrorBanner error={reports.error} onRetry={() => void reports.refetch()} />}

      <Table className="mt-5">
        <thead>
          <tr>
            <Th>What was reported</Th>
            <Th>Reason</Th>
            <Th>Account</Th>
            <Th>Reported by</Th>
            <Th>Waiting</Th>
            <Th>Status</Th>
            <Th>On this target</Th>
          </tr>
        </thead>
        <tbody>
          {reports.isPending && <SkeletonRows columns={COLUMNS} />}

          {!reports.isPending && !rows.length && (
            <tr>
              <Td colSpan={COLUMNS} className="py-12 text-center text-muted-foreground">
                {unfiltered ? (
                  <span className="inline-flex items-center gap-2">
                    <CircleCheck aria-hidden className="size-5 text-success" />
                    No open reports
                  </span>
                ) : 'No reports match these filters.'}
              </Td>
            </tr>
          )}

          {rows.map((report, index) => {
            const Icon = TARGET_ICONS[report.targetType] ?? Image;
            return (
              <LinkRow key={report.reportId} to={`/reports/${report.reportId}`}>
                <Td className="min-w-64 max-w-md">
                  <div className="flex items-start gap-3">
                    {report.targetThumbUrl ? (
                      <span className="relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-secondary">
                        <img src={report.targetThumbUrl} alt="" className="size-full scale-125 object-cover blur-[6px]" />
                        <Icon aria-hidden className="absolute size-4 text-white drop-shadow" />
                      </span>
                    ) : (
                      <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand dark:text-primary">
                        <Icon className="size-4.5" />
                      </span>
                    )}
                    <div className="min-w-0">
                      {/* The row's one link: j/k move between these, Enter opens, and a screen reader
                          hears the whole report in it. The rest of the row is clickable too. */}
                      <Link
                        ref={(node) => { links.current[index] = node; }}
                        to={`/reports/${report.reportId}`}
                        className="font-display font-bold text-foreground underline-offset-4 hover:text-primary hover:underline"
                      >
                        {targetLabel(report.targetType)}
                        <span className="sr-only">
                          {` reported for ${reasonLabel(report.reason)}, ${statusLabel(report.status)}`}
                        </span>
                      </Link>
                      <p className={report.targetPreview ? 'line-clamp-2 break-words' : 'text-muted-foreground italic'}>
                        {report.targetPreview || (report.targetType === 'USER' ? 'The account itself' : 'No text')}
                      </p>
                    </div>
                  </div>
                </Td>
                <Td className="min-w-40 max-w-64">
                  <span className="font-semibold">{reasonLabel(report.reason)}</span>
                  {report.details && (
                    <p className="line-clamp-2 break-words text-muted-foreground" title={report.details}>
                      &ldquo;{report.details}&rdquo;
                    </p>
                  )}
                </Td>
                <Td>
                  <div className="flex items-center gap-2">
                    <Avatar name={report.reportedUsername} />
                    <div className="min-w-0">
                      <Link to={`/users/${report.reportedUserId}`} className="font-semibold underline-offset-4 hover:text-primary hover:underline">
                        @{report.reportedUsername}
                      </Link>
                      {report.reportedUserStatus !== 'ACTIVE' && (
                        <div><StatusBadge status={report.reportedUserStatus} /></div>
                      )}
                    </div>
                  </div>
                </Td>
                <Td className="text-muted-foreground">
                  <Link to={`/users/${report.reporterId}`} className="underline-offset-4 hover:text-primary hover:underline">
                    @{report.reporterUsername}
                  </Link>
                </Td>
                <Td className="whitespace-nowrap">
                  <span className="font-semibold">{ageSince(report.createdAt)}</span>
                </Td>
                <Td><StatusBadge status={report.status} /></Td>
                <Td className="tabular-nums">
                  {report.openReportsOnTarget > 1
                    ? <span className="rounded-full border border-terracotta/40 bg-terracotta-soft px-2 py-0.5 text-xs font-bold text-foreground">{`${report.openReportsOnTarget} open`}</span>
                    : <span className="text-muted-foreground">—</span>}
                </Td>
              </LinkRow>
            );
          })}
        </tbody>
      </Table>

      {reports.hasNextPage && (
        <Button
          className="mt-4"
          variant="outline"
          disabled={reports.isFetchingNextPage}
          onClick={() => void reports.fetchNextPage()}
        >
          {reports.isFetchingNextPage ? 'Loading…' : 'Load more'}
        </Button>
      )}

      {filters.reason !== 'ANY' && (
        <p className="mt-3 text-muted-foreground">
          The reason filter applies to the {reports.data?.length ?? 0} reports loaded so far. Load more
          to search further back.
        </p>
      )}
    </section>
  );
}

function Key({ children }: { children: ReactNode }) {
  return <kbd className="rounded-md border border-input bg-card px-1.5 font-sans text-xs shadow-xs">{children}</kbd>;
}

function Filters({ filters, onChange }: {
  filters: ReportFilters;
  onChange: (filters: ReportFilters) => void;
}) {
  return (
    <FilterBar>
      <Labelled id="filter-status" label="Status">
        <Select
          id="filter-status"
          value={filters.status}
          onChange={(event) => onChange({ ...filters, status: event.target.value as ReportFilters['status'] })}
        >
          <option value="ANY">Any</option>
          {REPORT_STATUSES.map((status) => (
            <option key={status} value={status}>{statusLabel(status)}</option>
          ))}
        </Select>
      </Labelled>

      <Labelled id="filter-type" label="Type">
        <Select
          id="filter-type"
          value={filters.type}
          onChange={(event) => onChange({ ...filters, type: event.target.value as ReportFilters['type'] })}
        >
          <option value="ANY">Any</option>
          {TARGET_TYPES.map((type) => (
            <option key={type} value={type}>{targetLabel(type)}</option>
          ))}
        </Select>
      </Labelled>

      <Labelled id="filter-reason" label="Reason">
        <Select
          id="filter-reason"
          value={filters.reason}
          onChange={(event) => onChange({ ...filters, reason: event.target.value as ReportFilters['reason'] })}
        >
          <option value="ANY">Any</option>
          {REPORT_REASONS.map((reason) => (
            <option key={reason} value={reason}>{reasonLabel(reason)}</option>
          ))}
        </Select>
      </Labelled>
    </FilterBar>
  );
}

function Labelled({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return <FilterField id={id} label={label}>{children}</FilterField>;
}
