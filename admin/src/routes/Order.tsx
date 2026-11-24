// One order as an admin sees it (design §14; security doc SP-19; K6 P4.1–P4.2): its state and flags,
// what needs doing, the people (buyer, shop with its Lipa code, agent), items and totals, the
// address, the timeline with admin notes, the bill, each payment attempt with the masked gateway
// request and answer, the callbacks and status answers for its bill, the delivery, and what admins
// have done to it.
//
// The money actions, each with a note the audit log keeps: **resolve a held payment** (settle it
// once the gateway's record shows the money reached the seller as it should, or fail it), **decide
// a problem** (refunded by the seller, or closed without a refund), **record a refund** (Refund
// owed is cleared), **unlock the handover** after five wrong codes. Kidili holds no money (D-23):
// nothing here moves any. The agent's location trail can be shown only after a problem was raised,
// and every look is in the audit log (SP-15).
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  channelLabel, flagLabel, heldReasonLabel, type OrderActionName, useOrder, useOrderAction, useOrderLocations,
} from '@/api/orders';
import { errorMessage } from '@/api/errors';
import { tzs } from '@/api/products';
import { Avatar } from '@/components/Avatar';
import { BackLink } from '@/components/BackLink';
import { ErrorBanner } from '@/components/ErrorBanner';
import { Modal } from '@/components/Modal';
import { type HistoryEntry, ModerationList } from '@/components/ModerationList';
import { NoteDialog } from '@/components/NoteDialog';
import { StatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Table, Td, Th } from '@/components/ui/table';
import { when } from '@/lib/moderation-labels';
import { statusLabel } from '@/lib/status';
import { showToast } from '@/lib/toast';

interface Person {
  id: string; username: string; displayName: string | null; avatarUrl: string | null; status?: string;
  shopName?: string; lipaCode?: string | null; suspendedAt?: string | null; suspendedReason?: string | null;
}
interface Item { optionId: string | null; name: string; optionLabel: string | null; priceTzs: number; quantity: number }
interface Address { text: string; region?: string | null; landmark?: string | null; lat?: number | null; lng?: number | null }
interface Event { seq: number; kind: string; status: string; actor: string; note: string | null; at: string }
interface Bill {
  reference: string; gatewayRef: string | null; amountTzs: number; merchantCode: string; status: string; tries: number;
  lastError: string | null; issuedAt: string | null; paidAt: string | null; requestLog: unknown;
}
interface Attempt {
  id: string; channel: string; msisdn: string | null; status: string; providerRef: string | null; amountTzs: number | null;
  gatewayMessage: string | null; heldReason: string | null; requestLog: unknown; createdAt: string; settledAt: string | null;
}
interface Result {
  id: string; source: string; reference: string; outcome: string; amountTzs: number | null; merchantCode: string | null;
  resultMessage: string | null; processing: string; reason: string | null; sourceIp: string | null; payload: unknown; receivedAt: string;
}
interface Delivery {
  status: string; agent: Person | null; agentIsSeller: boolean; assignedAt: string | null; collectedAt: string | null;
  deliveredAt: string | null; failedAt: string | null; failReason: string | null;
}

interface Pending { action: OrderActionName; yes?: boolean; attemptId?: string }

export default function Order() {
  const { id = '' } = useParams();
  const order = useOrder(id);
  const [pending, setPending] = useState<Pending | null>(null);
  const [trail, setTrail] = useState(false);
  const data = order.data;

  if (order.isPending) return <p className="text-muted-foreground">Loading the order…</p>;
  if (order.isError || !data) return <ErrorBanner error={order.error} onRetry={() => void order.refetch()} />;

  const buyer = data.buyer as Person | null;
  const seller = data.seller as Person | null;
  const items = data.items as unknown as Item[];
  const address = data.address as Address | null;
  const events = data.events as unknown as Event[];
  const bill = data.bill as Bill | null;
  const attempts = data.attempts as unknown as Attempt[];
  const results = data.results as unknown as Result[];
  const delivery = data.delivery as Delivery | null;
  const history = data.history as unknown as HistoryEntry[];
  const held = attempts.filter((a) => a.status === 'HELD');
  const problem = data.status === 'PROBLEM_RAISED';
  const owed = data.flags.includes('REFUND_OWED');
  const locked = data.flags.includes('HANDOVER_LOCKED');
  const nothingToDo = !held.length && !problem && !owed && !locked;

  return (
    <section>
      <BackLink to="/orders">Back to orders</BackLink>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-xl font-semibold">Order #{data.number}</h1>
          <p className="text-muted-foreground">
            {tzs(data.totalTzs)} · {data.fulfilment === 'PICKUP' ? 'pick-up' : 'delivery'} · placed {when(data.createdAt)}
          </p>
        </div>
        <StatusBadge status={data.status} />
        {data.flags.map((f) => <StatusBadge key={f} status={f} />)}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          {problem && (
            <Card className="border-warning/40 p-4">
              <h2 className="font-semibold">The buyer raised a problem{data.problemAt ? ` · ${when(data.problemAt)}` : ''}</h2>
              {data.problemDetails && <p className="mt-1 whitespace-pre-wrap">“{data.problemDetails}”</p>}
            </Card>
          )}
          {data.status === 'CANCELLED' && (
            <Card className="p-4">
              <h2 className="font-semibold">Cancelled{data.cancelledBy ? ` by the ${data.cancelledBy.toLowerCase()}` : ''}{data.cancelledAt ? ` · ${when(data.cancelledAt)}` : ''}</h2>
              {data.cancelReason && <p className="mt-1">“{data.cancelReason}”</p>}
            </Card>
          )}

          <Card className="p-4">
            <h2 className="font-semibold">People</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {buyer && <PersonLine role="Buyer" person={buyer} extra={data.phone ?? undefined} />}
              {seller && (
                <PersonLine role={`Shop · ${seller.shopName ?? ''}`} person={seller}
                  extra={seller.lipaCode ? `Lipa code ${seller.lipaCode}` : 'No Lipa code'} suspended={!!seller.suspendedAt} />
              )}
              {delivery?.agent && (
                <PersonLine role={delivery.agentIsSeller ? 'Delivered by the shop' : 'Delivery agent'} person={delivery.agent} />
              )}
            </div>
          </Card>

          <Card className="p-4">
            <h2 className="font-semibold">Items</h2>
            <ul className="mt-2 space-y-1">
              {items.map((item, i) => (
                <li key={item.optionId ?? i} className="flex justify-between gap-3">
                  <span>{item.name}{item.optionLabel ? ` · ${item.optionLabel}` : ''} × {item.quantity}</span>
                  <span className="tabular-nums">{tzs(item.priceTzs * item.quantity)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-3 space-y-0.5 border-t pt-2 tabular-nums">
              <Row label="Items" value={tzs(data.itemsTzs)} />
              <Row label={data.fulfilment === 'PICKUP' ? 'Pick-up' : 'Delivery'} value={data.deliveryTzs > 0 ? tzs(data.deliveryTzs) : 'Free'} />
              <Row label="Total" value={tzs(data.totalTzs)} strong />
            </dl>
            {address && (
              <p className="mt-3 text-muted-foreground">
                Deliver to: {[address.text, address.landmark && `near ${address.landmark}`, address.region].filter(Boolean).join(', ')}
              </p>
            )}
            {data.note && <p className="mt-1 text-muted-foreground">Buyer’s note: “{data.note}”</p>}
          </Card>

          <Card className="p-4">
            <h2 className="font-semibold">Bill</h2>
            {!bill ? <p className="mt-2 text-muted-foreground">No bill.</p> : (
              <>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <StatusBadge status={`BILL_${bill.status}`} />
                  <span className="font-mono">{bill.reference}</span>
                  {bill.gatewayRef && <span className="text-muted-foreground">gateway {bill.gatewayRef}</span>}
                </div>
                <p className="mt-1 text-muted-foreground">
                  {tzs(bill.amountTzs)} to merchant {bill.merchantCode}
                  {bill.issuedAt && ` · issued ${when(bill.issuedAt)}`}{bill.paidAt && ` · paid ${when(bill.paidAt)}`}
                  {bill.tries > 1 && ` · ${bill.tries} tries`}
                </p>
                {bill.lastError && <p className="mt-1 text-destructive">Last error: {bill.lastError}</p>}
                <GatewayLog log={bill.requestLog} />
              </>
            )}
          </Card>

          <Card className="p-4">
            <h2 className="font-semibold">Payment attempts</h2>
            {!attempts.length ? <p className="mt-2 text-muted-foreground">No payment was started.</p> : (
              <ul className="mt-2 space-y-3">
                {attempts.map((a) => (
                  <li key={a.id} className="border-l-2 pl-3" data-testid={`attempt-${a.id}`}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{channelLabel(a.channel)}</span>
                      {a.msisdn && <span className="text-muted-foreground">{a.msisdn}</span>}
                      <StatusBadge status={`PAY_${a.status}`} />
                      {a.amountTzs !== null && <span className="tabular-nums">{tzs(a.amountTzs)}</span>}
                    </div>
                    <p className="text-muted-foreground">
                      Started {when(a.createdAt)}{a.settledAt && ` · settled ${when(a.settledAt)}`}{a.providerRef && ` · ref ${a.providerRef}`}
                    </p>
                    {a.heldReason && <p className="text-warning">{heldReasonLabel(a.heldReason)}</p>}
                    {a.gatewayMessage && <p>Gateway: “{a.gatewayMessage}”</p>}
                    <GatewayLog log={a.requestLog} />
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-4">
            <h2 className="font-semibold">Callbacks and status answers</h2>
            {!results.length ? <p className="mt-2 text-muted-foreground">None for this bill.</p> : (
              <Table className="mt-2">
                <thead><tr><Th>Received</Th><Th>From</Th><Th>Outcome</Th><Th>Amount · merchant</Th><Th>Applied</Th></tr></thead>
                <tbody>
                  {results.map((r) => (
                    <tr key={r.id}>
                      <Td className="whitespace-nowrap">{when(r.receivedAt)}</Td>
                      <Td>{r.source === 'CALLBACK' ? 'Callback' : 'Status query'}<p className="font-mono text-muted-foreground">{r.reference}</p></Td>
                      <Td>{r.outcome.toLowerCase()}{r.resultMessage ? ` · ${r.resultMessage}` : ''}</Td>
                      <Td className="tabular-nums">{r.amountTzs !== null ? tzs(r.amountTzs) : '—'} · {r.merchantCode ?? '—'}</Td>
                      <Td><StatusBadge status={`RESULT_${r.processing}`} />{r.reason && <p className="text-muted-foreground">{r.reason}</p>}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>

          {delivery && data.fulfilment === 'DELIVERY' && (
            <Card className="p-4">
              <h2 className="font-semibold">Delivery</h2>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <StatusBadge status={`DELIVERY_${delivery.status}`} />
                {data.handoverTries > 0 && <span className="text-muted-foreground">{data.handoverTries} wrong handover {data.handoverTries === 1 ? 'code' : 'codes'}</span>}
              </div>
              <p className="mt-1 text-muted-foreground">
                {[delivery.assignedAt && `assigned ${when(delivery.assignedAt)}`, delivery.collectedAt && `collected ${when(delivery.collectedAt)}`,
                  delivery.deliveredAt && `delivered ${when(delivery.deliveredAt)}`, delivery.failedAt && `failed ${when(delivery.failedAt)}`]
                  .filter(Boolean).join(' · ') || 'Not assigned yet'}
              </p>
              {delivery.failReason && <p className="mt-1">Agent: “{delivery.failReason}”</p>}
              <p className="mt-2 text-muted-foreground">
                {data.locationPoints} location {data.locationPoints === 1 ? 'point' : 'points'} kept
                {data.locationPoints > 0 && !data.problemAt && ' · shown only once a problem is raised'}
              </p>
              {data.locationPoints > 0 && data.problemAt && (
                <Button className="mt-2" variant="outline" size="sm" onClick={() => setTrail(true)}>Show the location trail</Button>
              )}
            </Card>
          )}

          <Card className="p-4">
            <h2 className="font-semibold">Timeline</h2>
            <ul className="mt-2 space-y-2">
              {events.map((e) => (
                <li key={e.seq} className="border-l-2 pl-3">
                  <p className="font-medium">{eventLabel(e)}</p>
                  <p className="text-muted-foreground">{e.actor.toLowerCase()} · {when(e.at)}</p>
                  {e.note && <p className="whitespace-pre-wrap">{e.note}</p>}
                </li>
              ))}
            </ul>
          </Card>

          <Card className="p-4">
            <h2 className="font-semibold">Admin history</h2>
            {history.length ? <ModerationList entries={history} /> : <p className="mt-2 text-muted-foreground">No admin has acted on this order.</p>}
          </Card>
        </div>

        <Card className="h-fit p-4">
          <h2 className="font-semibold">Actions</h2>
          {nothingToDo && <p className="mt-2 text-muted-foreground">Nothing waits for an admin on this order.</p>}
          <div className="mt-3 flex flex-col gap-2">
            {held.map((a) => (
              <div key={a.id} className="space-y-2 rounded-lg border p-3">
                <p className="font-medium">Held payment · {channelLabel(a.channel)}{a.amountTzs !== null ? ` · ${tzs(a.amountTzs)}` : ''}</p>
                {a.heldReason && <p className="text-muted-foreground">{heldReasonLabel(a.heldReason)}. Check the gateway’s record first.</p>}
                <Button onClick={() => setPending({ action: 'resolvePayment', yes: true, attemptId: a.id })}>Settle: it reached the seller</Button>
                <Button variant="outline" onClick={() => setPending({ action: 'resolvePayment', yes: false, attemptId: a.id })}>Fail this payment</Button>
              </div>
            ))}
            {problem && (
              <>
                <Button onClick={() => setPending({ action: 'decideProblem', yes: true })}>Close: the seller refunded</Button>
                <Button variant="outline" onClick={() => setPending({ action: 'decideProblem', yes: false })}>Close without a refund</Button>
              </>
            )}
            {owed && <Button onClick={() => setPending({ action: 'recordRefund' })}>Record the seller’s refund</Button>}
            {locked && <Button variant="outline" onClick={() => setPending({ action: 'unlockHandover' })}>Unlock the handover</Button>}
            {seller && (
              <Link className="text-primary underline-offset-4 hover:underline" to={`/users/${seller.id}`}>Open the seller’s account</Link>
            )}
          </div>
        </Card>
      </div>

      {pending && (
        <ActionDialog orderId={data.orderId} number={data.number} total={data.totalTzs} pending={pending} flagWords={data.flags.map(flagLabel)}
          onClose={() => setPending(null)} />
      )}
      {trail && <LocationTrail orderId={data.orderId} onClose={() => setTrail(false)} />}
    </section>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={strong ? 'flex justify-between font-semibold' : 'flex justify-between text-muted-foreground'}>
      <dt>{label}</dt><dd>{value}</dd>
    </div>
  );
}

function PersonLine({ role, person, extra, suspended }: { role: string; person: Person; extra?: string; suspended?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <Avatar src={person.avatarUrl} name={person.displayName || person.username} />
      <div className="min-w-0">
        <p className="text-muted-foreground">{role}</p>
        <Link to={`/users/${person.id}`} className="font-semibold underline-offset-4 hover:text-primary hover:underline">@{person.username}</Link>
        {person.status && person.status !== 'ACTIVE' && <StatusBadge className="ml-2" status={person.status} />}
        {suspended && <StatusBadge className="ml-2" status="SUSPENDED" />}
        {extra && <p className="text-muted-foreground">{extra}</p>}
      </div>
    </div>
  );
}

/** The masked request and answer the API kept (SP-11): folded away, read when needed. */
function GatewayLog({ log }: { log: unknown }) {
  if (!log || (typeof log === 'object' && Object.keys(log).length === 0)) return null;
  return (
    <details className="mt-1">
      <summary className="cursor-pointer text-muted-foreground">Gateway request and answer (masked)</summary>
      <pre className="mt-1 max-h-64 overflow-auto rounded-md bg-secondary p-2 text-xs">{JSON.stringify(log, null, 2)}</pre>
    </details>
  );
}

const EVENT_WORDS: Record<string, string> = {
  'ORDER.AWAITING_PAYMENT': 'Order placed', 'ORDER.PAID_LATE': 'Paid after the deadline', 'ORDER.REFUND_RECORDED': 'Refund recorded',
  'PAYMENT.BILL_ISSUED': 'Bill issued', 'PAYMENT.BILL_FAILED': 'Bill couldn’t be issued', 'PAYMENT.DOUBLE_PAID': 'Paid a second time',
  'PAYMENT.PAID_LATE_NO_STOCK': 'Paid after cancelling, stock gone: refund owed', 'DELIVERY.WRONG_CODE': 'A wrong handover code',
  'DELIVERY.HANDOVER_LOCKED': 'Handover locked after 5 wrong codes', 'DELIVERY.HANDOVER_UNLOCKED': 'Handover unlocked',
};

function eventLabel(e: Event): string {
  const words = EVENT_WORDS[`${e.kind}.${e.status}`];
  if (words) return words;
  const prefix = e.kind === 'PAYMENT' ? 'PAY_' : e.kind === 'DELIVERY' ? 'DELIVERY_' : '';
  const label = statusLabel(`${prefix}${e.status}`);
  return e.kind === 'PAYMENT' ? `Payment: ${label.toLowerCase()}` : label;
}

const DIALOGS: Record<string, { title: string; confirm: string; destructive?: boolean; description: (total: string) => string }> = {
  'resolvePayment:yes': {
    title: 'Settle this held payment?', confirm: 'Settle it',
    description: () => 'Only when the gateway’s record shows the money reached the seller’s Lipa account as it should. The order becomes paid and both people are told.',
  },
  'resolvePayment:no': {
    title: 'Fail this held payment?', confirm: 'Fail it', destructive: true,
    description: () => 'The attempt is marked as not paid. If money did move, say in the note what the seller must refund.',
  },
  'decideProblem:yes': {
    title: 'Close the problem as refunded?', confirm: 'Refunded',
    description: (total) => `Only once the seller has refunded the buyer through Lipa (up to ${total}). The order becomes Refunded.`,
  },
  'decideProblem:no': {
    title: 'Close the problem without a refund?', confirm: 'Close it',
    description: () => 'The order is completed. Say in the note why: the buyer reads the outcome.',
  },
  recordRefund: {
    title: 'Record the seller’s refund?', confirm: 'Record it',
    description: (total) => `Only once the seller has refunded the buyer (${total} for the order). Refund owed is cleared. Write the Lipa reference in the note.`,
  },
  unlockHandover: {
    title: 'Unlock the handover?', confirm: 'Unlock',
    description: () => 'Five wrong codes were typed. Unlocking lets the agent or shop try the buyer’s code again.',
  },
};

function ActionDialog({ orderId, number, total, pending, flagWords, onClose }: {
  orderId: string; number: number; total: number; pending: Pending; flagWords: string[]; onClose: () => void;
}) {
  const action = useOrderAction(pending.action, orderId);
  const key = pending.yes === undefined ? pending.action : `${pending.action}:${pending.yes ? 'yes' : 'no'}`;
  const dialog = DIALOGS[key]!;
  return (
    <NoteDialog
      title={dialog.title}
      description={<>{dialog.description(tzs(total))}{flagWords.length ? <> Order #{number} is flagged: {flagWords.join(', ')}.</> : null}</>}
      confirmLabel={dialog.confirm}
      destructive={dialog.destructive}
      pending={action.isPending}
      error={action.error}
      onClose={onClose}
      onConfirm={({ note }) => action.mutate({ note, yes: pending.yes, attemptId: pending.attemptId }, {
        onSuccess: () => { onClose(); showToast('Done, and recorded in the audit log'); },
      })}
    />
  );
}

function LocationTrail({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const trail = useOrderLocations(orderId);
  const points = trail.data?.items ?? [];
  return (
    <Modal title="The delivery’s location trail" onClose={onClose}
      description="Shown only because a problem was raised on this order. Opening it is recorded in the audit log with your name.">
      {!trail.isSuccess ? (
        <div className="space-y-3">
          {trail.isError && <p role="alert" className="text-destructive">{errorMessage(trail.error)}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button onClick={() => trail.mutate()} disabled={trail.isPending}>{trail.isPending ? 'Loading…' : 'Show it'}</Button>
          </div>
        </div>
      ) : (
        <ul className="max-h-80 space-y-1 overflow-auto tabular-nums">
          {points.length === 0 && <li className="text-muted-foreground">No points.</li>}
          {points.map((p) => (
            <li key={p.at}>
              {when(p.at)} ·{' '}
              <a className="text-primary underline-offset-4 hover:underline" target="_blank" rel="noreferrer"
                href={`https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=17/${p.lat}/${p.lng}`}>
                {p.lat.toFixed(5)}, {p.lng.toFixed(5)}
              </a>
              <span className="text-muted-foreground"> · ±{Math.round(p.accuracyM)} m</span>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
