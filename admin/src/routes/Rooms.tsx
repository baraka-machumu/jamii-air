// Udaku rooms (App Flow §16.11; BR-UD-09/11, Kidili K4.5): every room, newest first, searched by
// its name or its host's username and filtered by state. The open-reports column — reports on the
// room or any of its posts — is the one that says which room needs a look.
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { DEFAULT_ROOM_FILTERS, ROOM_STATES, type RoomFilters, roomState, topicLabel, useRooms } from '@/api/rooms';
import { useDebounced } from '@/api/users';
import { ErrorBanner } from '@/components/ErrorBanner';
import { PageHeader } from '@/components/PageHeader';
import { SkeletonRows } from '@/components/SkeletonRows';
import { StatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Table, Td, Th } from '@/components/ui/table';
import { ageSince, count } from '@/lib/format';
import { statusLabel } from '@/lib/status';

const COLUMNS = 6;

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

      <div className="mt-3 flex flex-wrap items-end gap-3">
        <div className="min-w-64 flex-1">
          <label htmlFor="room-search" className="block text-muted-foreground">Search</label>
          <Input id="room-search" className="mt-1" type="search" value={typed} placeholder="Room name or host username"
            onChange={(event) => setTyped(event.target.value)} />
        </div>
        <div>
          <label htmlFor="room-state" className="block text-muted-foreground">State</label>
          <Select id="room-state" className="mt-1" value={state} onChange={(event) => setState(event.target.value as RoomFilters['state'])}>
            <option value="ANY">Any</option>
            {ROOM_STATES.map((option) => <option key={option} value={option}>{statusLabel(option)}</option>)}
          </Select>
        </div>
      </div>

      {rooms.isError && <ErrorBanner error={rooms.error} onRetry={() => void rooms.refetch()} />}

      <Table className="mt-4">
        <thead>
          <tr><Th>Room</Th><Th>Host</Th><Th>Members</Th><Th>Posts</Th><Th>Open reports</Th><Th>Started</Th></tr>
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
              <tr key={room.roomId} className="focus-within:bg-secondary/60 hover:bg-secondary/40">
                <Td>
                  <Link to={`/rooms/${room.roomId}`} className="flex items-center gap-2 text-primary underline-offset-4 hover:underline">
                    {room.avatarUrl
                      ? <img src={room.avatarUrl} alt="" className="size-7 rounded-md object-cover" />
                      : <span className="size-7 rounded-md bg-secondary" aria-hidden="true" />}
                    <span className="font-medium">{room.name}</span>
                  </Link>
                  <p className="ml-9 text-muted-foreground">
                    {topicLabel(room.topic)}
                    {!room.isListed && ' · unlisted'}
                    {room.isVerified && ' · verified'}
                    {current !== 'OPEN' && <StatusBadge className="ml-2" status={current} />}
                  </p>
                </Td>
                <Td>
                  <Link to={`/users/${room.hostId}`} className="text-primary underline-offset-4 hover:underline">@{room.hostUsername}</Link>
                </Td>
                <Numeric>{count(room.memberCount)}</Numeric>
                <Numeric>{count(room.postCount)}</Numeric>
                <Numeric>
                  {room.openReports > 0 ? <span className="font-medium">{count(room.openReports)}</span> : <span className="text-muted-foreground">—</span>}
                </Numeric>
                <Td className="whitespace-nowrap text-muted-foreground">{ageSince(room.createdAt)} ago</Td>
              </tr>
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
