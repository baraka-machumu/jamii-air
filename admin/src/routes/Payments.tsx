// Shops → Payments (design §14; security doc SP-05, SP-19; K6 P4.2): the queues that wait for an
// admin — **Held** (a success whose amount or merchant code did not match the bill: never marked
// paid until an admin has looked at the gateway's record), **Paid twice** and **Refund owed** (the
// seller owes the buyer a refund through Lipa; record it on the order once made), **Unmatched
// callbacks** (the gateway told us about a bill that is not ours) — and every payment. A row opens
// its order, where the actions are.
import { useState } from 'react';
import { Link } from 'react-router';
import {
  channelLabel, heldReasonLabel, PAYMENT_QUEUES, type PaymentQueue, queueLabel, usePayments, useUnmatchedResults,
} from '@/api/orders';
import { tzs } from '@/api/products';
import { ErrorBanner } from '@/components/ErrorBanner';
import { PageHeader } from '@/components/PageHeader';
import { SkeletonRows } from '@/components/SkeletonRows';
import { StatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { LinkRow, Table, Td, Th } from '@/components/ui/table';
import { ageSince } from '@/lib/format';
import { when } from '@/lib/moderation-labels';

const EMPTY: Record<PaymentQueue, string> = {
  HELD: 'No payment is held. Nothing to check.',
  DOUBLE_PAID: 'No order was paid twice.',
  REFUND_OWED: 'No refund is owed.',
  UNMATCHED: 'Every callback matched a bill.',
  ALL: 'No payments yet.',
};

export default function Payments() {
  const [queue, setQueue] = useState<PaymentQueue>('HELD');

  return (
    <section>
      <PageHeader
        title="Payments"
        description="Buyers pay straight into the seller’s Lipa account through the Jamii gateway. A payment that doesn’t match its bill is held here and never counts as paid until you have checked the gateway’s record."
        actions={
          <div role="group" aria-label="Payments" className="flex flex-wrap gap-0.5 rounded-full border bg-card p-1 shadow-card">
            {PAYMENT_QUEUES.map((option) => (
              <Button key={option} size="sm" variant={option === queue ? 'default' : 'ghost'} aria-pressed={option === queue}
                onClick={() => setQueue(option)}>
                {queueLabel(option)}
              </Button>
            ))}
          </div>
        }
      />
      {queue === 'UNMATCHED' ? <Unmatched /> : <Attempts key={queue} queue={queue} />}
    </section>
  );
}

const ATTEMPT_COLUMNS = 6;

function Attempts({ queue }: { queue: Exclude<PaymentQueue, 'UNMATCHED'> }) {
  const payments = usePayments(queue);
  const rows = payments.data ?? [];
  return (
    <>
      {payments.isError && <ErrorBanner error={payments.error} onRetry={() => void payments.refetch()} />}
      <Table className="mt-4">
        <thead>
          <tr><Th>Order</Th><Th>Shop · buyer</Th><Th>Paid with</Th><Th>Amount</Th><Th>State</Th><Th>Started</Th></tr>
        </thead>
        <tbody>
          {payments.isPending && <SkeletonRows columns={ATTEMPT_COLUMNS} />}
          {!payments.isPending && !rows.length && (
            <tr><Td colSpan={ATTEMPT_COLUMNS} className="py-10 text-center text-muted-foreground">{EMPTY[queue]}</Td></tr>
          )}
          {rows.map((p) => (
            <LinkRow key={p.attemptId} to={`/orders/${p.orderId}`}>
              <Td>
                <Link to={`/orders/${p.orderId}`} className="font-display font-bold text-foreground underline-offset-4 hover:text-primary hover:underline">
                  #{p.orderNumber}
                </Link>
                <div className="mt-0.5 flex flex-wrap gap-1"><StatusBadge status={p.orderStatus} />{p.flags.map((f) => <StatusBadge key={f} status={f} />)}</div>
              </Td>
              <Td>
                <span className="font-semibold">{p.shopName ?? '—'}</span>
                {p.buyerUsername && <p className="text-muted-foreground">@{p.buyerUsername}</p>}
              </Td>
              <Td>{channelLabel(p.channel)}</Td>
              <Td className="tabular-nums">
                <span className="font-semibold">{p.amountTzs !== null ? tzs(p.amountTzs) : '—'}</span>
                {p.amountTzs !== null && p.amountTzs !== p.billAmountTzs && <p className="text-warning">bill {tzs(p.billAmountTzs)}</p>}
              </Td>
              <Td>
                <StatusBadge status={`PAY_${p.status}`} />
                {p.heldReason && <p className="mt-0.5 text-muted-foreground">{heldReasonLabel(p.heldReason)}</p>}
                {p.gatewayMessage && <p className="mt-0.5 text-muted-foreground">“{p.gatewayMessage}”</p>}
              </Td>
              <Td className="whitespace-nowrap text-muted-foreground">{ageSince(p.createdAt)} ago</Td>
            </LinkRow>
          ))}
        </tbody>
      </Table>
      {payments.hasNextPage && (
        <Button className="mt-4" variant="outline" disabled={payments.isFetchingNextPage} onClick={() => void payments.fetchNextPage()}>
          {payments.isFetchingNextPage ? 'Loading…' : 'Load more'}
        </Button>
      )}
    </>
  );
}

const RESULT_COLUMNS = 5;

/** A callback for no bill of ours: nothing was applied. Worth a word with the gateway team if they repeat. */
function Unmatched() {
  const results = useUnmatchedResults();
  const rows = results.data ?? [];
  return (
    <>
      <p className="mt-4 text-muted-foreground">
        The gateway sent these for a bill reference Kidili doesn’t have, so nothing was changed. If they keep coming, ask the gateway team.
      </p>
      {results.isError && <ErrorBanner error={results.error} onRetry={() => void results.refetch()} />}
      <Table className="mt-4">
        <thead><tr><Th>Received</Th><Th>Reference</Th><Th>Outcome</Th><Th>Amount · merchant</Th><Th>From</Th></tr></thead>
        <tbody>
          {results.isPending && <SkeletonRows columns={RESULT_COLUMNS} />}
          {!results.isPending && !rows.length && (
            <tr><Td colSpan={RESULT_COLUMNS} className="py-10 text-center text-muted-foreground">{EMPTY.UNMATCHED}</Td></tr>
          )}
          {rows.map((r) => (
            <tr key={r.resultId}>
              <Td className="whitespace-nowrap">{when(r.receivedAt)}</Td>
              <Td className="font-mono">{r.billReference ?? r.reference}</Td>
              <Td>{r.outcome.toLowerCase()}{r.resultMessage ? ` · ${r.resultMessage}` : ''}{r.reason ? <p className="text-muted-foreground">{r.reason}</p> : null}</Td>
              <Td className="tabular-nums">{r.amountTzs !== null ? tzs(r.amountTzs) : '—'} · {r.merchantCode ?? '—'}</Td>
              <Td className="text-muted-foreground">{r.source === 'CALLBACK' ? 'Callback' : 'Status query'}{r.sourceIp ? ` · ${r.sourceIp}` : ''}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {results.hasNextPage && (
        <Button className="mt-4" variant="outline" disabled={results.isFetchingNextPage} onClick={() => void results.fetchNextPage()}>
          {results.isFetchingNextPage ? 'Loading…' : 'Load more'}
        </Button>
      )}
    </>
  );
}
