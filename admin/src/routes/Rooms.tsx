// Udaku rooms (App Flow §16.11; BR-UD-09/11, Kidili K4.5): every room, newest first, searched by
// its name or its host's username and filtered by state. The open-reports column — reports on the
// room or any of its posts — is the one that says which room needs a look.
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { DEFAULT_ROOM_FILTERS, ROOM_STATES, type RoomFilters, roomState, topicLabel, useRooms } from '@/api/rooms';
import { useDebounced } from '@/api/users';
import { BadgeCheck } from 'lucide-react';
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
import { ageSince, count } from '@/lib/format';
import { statusLabel } from '@/lib/status';

const COLUMNS = 7;

export default function Rooms() {
  const [typed, setTyped] = useState(DEFAULT_ROOM_FILTERS.q);
  const [state, setState] = useState<RoomFilters['state']>(DEFAULT_ROOM_FILTERS.state);
  const q = useDebounced(typed.trim());
  const rooms = useRooms({ q, state });
  const rows = rooms.data ?? [];

  return (
    <section>
      <PageHeader
        title="Udaku rooms"
        description="Broadcast rooms: one host posts, members react. Close a room or hide a post that breaks the rules; the host is shown your note as the reason."
      />

      <FilterBar>
        <FilterField id="room-search" label="Search" grow>
          <Input id="room-search" type="search" value={typed} placeholder="Room name or host username"
            onChange={(event) => setTyped(event.target.value)} />
        </FilterField>
        <FilterField id="room-state" label="State">
          <Select id="room-state" value={state} onChange={(event) => setState(event.target.value as RoomFilters['state'])}>
            <option value="ANY">Any</option>
            {ROOM_STATES.map((option) => <option key={option} value={option}>{statusLabel(option)}</option>)}
          </Select>
        </FilterField>
      </FilterBar>

      {rooms.isError && <ErrorBanner error={rooms.error} onRetry={() => void rooms.refetch()} />}

      <Table className="mt-4">
        <thead>
          <tr><Th>Room</Th><Th>Host</Th><Th>State</Th><Th>Members</Th><Th>Posts</Th><Th>Open reports</Th><Th>Started</Th></tr>
        </thead>
        <tbody>
          {rooms.isPending && <SkeletonRows columns={COLUMNS} />}
          {!rooms.isPending && !rows.length && (
            <tr><Td colSpan={COLUMNS} className="py-10 text-center text-muted-foreground">
              {q ? `No room matches “${q}”.` : 'No rooms yet.'}
            </Td></tr>
          )}
          {rows.map((room) => {
            const current = roomState(room);
            return (
              <LinkRow key={room.roomId} to={`/rooms/${room.roomId}`}>
                <Td>
                  <div className="flex items-center gap-2.5">
                    <Avatar src={room.avatarUrl} name={room.name} />
                    <div className="min-w-0">
                      <Link to={`/rooms/${room.roomId}`} className="font-display font-bold text-foreground underline-offset-4 hover:text-primary hover:underline">
                        {room.name}
                      </Link>
                      <p className="text-muted-foreground">
                        {topicLabel(room.topic)}
                        {!room.isListed && ' · unlisted'}
                        {room.isVerified && (
                          <span className="ml-1 inline-flex items-center gap-0.5 align-middle font-semibold text-success">
                            <BadgeCheck aria-hidden className="size-3.5" />verified
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                </Td>
                <Td>
                  <Link to={`/users/${room.hostId}`} className="underline-offset-4 hover:text-primary hover:underline">@{room.hostUsername}</Link>
                </Td>
                <Td><StatusBadge status={current} /></Td>
                <Numeric>{count(room.memberCount)}</Numeric>
                <Numeric>{count(room.postCount)}</Numeric>
                <Numeric>
                  {room.openReports > 0 ? <span className="font-bold text-destructive">{count(room.openReports)}</span> : <span className="text-muted-foreground">—</span>}
                </Numeric>
                <Td className="whitespace-nowrap text-muted-foreground">{ageSince(room.createdAt)} ago</Td>
              </LinkRow>
            );
          })}
        </tbody>
      </Table>

      {rooms.hasNextPage && (
        <Button className="mt-4" variant="outline" disabled={rooms.isFetchingNextPage} onClick={() => void rooms.fetchNextPage()}>
          {rooms.isFetchingNextPage ? 'Loading…' : 'Load more'}
        </Button>
      )}
    </section>
  );
}

function Numeric({ children }: { children: ReactNode }) {
  return <Td className="tabular-nums">{children}</Td>;
}
