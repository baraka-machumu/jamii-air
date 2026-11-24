// Shops → Orders (design §14; App Flow §16.11; K6 P4.1): every order, newest first, searched by its
// number, the shop or either person's username, and narrowed to one state and / or one flag
// (Refund owed, Paid twice, Handover locked). A row opens the order, where the money actions are.
import { useState } from 'react';
import { Link } from 'react-router';
import {
  DEFAULT_ORDER_FILTERS, flagLabel, ORDER_FLAGS, ORDER_STATUSES, type OrderFilters, useOrders,
} from '@/api/orders';
import { tzs } from '@/api/products';
import { useDebounced } from '@/api/users';
import { ErrorBanner } from '@/components/ErrorBanner';
import { FilterBar, FilterField } from '@/components/FilterBar';
import { PageHeader } from '@/components/PageHeader';
import { SkeletonRows } from '@/components/SkeletonRows';
import { StatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { LinkRow, Table, Td, Th } from '@/components/ui/table';
import { ageSince } from '@/lib/format';
import { statusLabel } from '@/lib/status';

const COLUMNS = 7;

export default function Orders() {
  const [typed, setTyped] = useState(DEFAULT_ORDER_FILTERS.q);
  const [status, setStatus] = useState<OrderFilters['status']>(DEFAULT_ORDER_FILTERS.status);
  const [flag, setFlag] = useState<OrderFilters['flag']>(DEFAULT_ORDER_FILTERS.flag);
  const q = useDebounced(typed.trim());
  const orders = useOrders({ q, status, flag });
  const rows = orders.data ?? [];
  const narrowed = !!q || status !== 'ANY' || flag !== 'ANY';

  return (
    <section>
      <PageHeader
        title="Orders"
        description="Every order placed in Shops. Buyers pay straight into the seller’s Lipa account, so Kidili holds no money: a refund is the seller’s to make, and you record it here once it is made."
      />

      <FilterBar>
        <FilterField id="order-search" label="Search" grow>
          <Input id="order-search" type="search" value={typed} placeholder="#1001, shop, buyer or seller username"
            onChange={(event) => setTyped(event.target.value)} />
        </FilterField>
        <FilterField id="order-status" label="State">
          <Select id="order-status" value={status} onChange={(event) => setStatus(event.target.value as OrderFilters['status'])}>
            <option value="ANY">Any state</option>
            {ORDER_STATUSES.map((option) => <option key={option} value={option}>{statusLabel(option)}</option>)}
          </Select>
        </FilterField>
        <FilterField id="order-flag" label="Flag">
          <Select id="order-flag" value={flag} onChange={(event) => setFlag(event.target.value as OrderFilters['flag'])}>
            <option value="ANY">Any or none</option>
            {ORDER_FLAGS.map((option) => <option key={option} value={option}>{flagLabel(option)}</option>)}
          </Select>
        </FilterField>
      </FilterBar>

      {orders.isError && <ErrorBanner error={orders.error} onRetry={() => void orders.refetch()} />}

      <Table className="mt-4">
        <thead>
          <tr><Th>Order</Th><Th>Shop</Th><Th>Buyer</Th><Th>Total</Th><Th>State</Th><Th>Payment · delivery</Th><Th>Placed</Th></tr>
        </thead>
        <tbody>
          {orders.isPending && <SkeletonRows columns={COLUMNS} />}
          {!orders.isPending && !rows.length && (
            <tr><Td colSpan={COLUMNS} className="py-10 text-center text-muted-foreground">
              {narrowed ? 'No order matches.' : 'No orders yet.'}
            </Td></tr>
          )}
          {rows.map((o) => (
            <LinkRow key={o.orderId} to={`/orders/${o.orderId}`}>
              <Td>
                <Link to={`/orders/${o.orderId}`} className="font-display font-bold text-foreground underline-offset-4 hover:text-primary hover:underline">
                  #{o.number}
                </Link>
                <p className="text-muted-foreground">{o.itemCount} {o.itemCount === 1 ? 'item' : 'items'} · {o.fulfilment === 'PICKUP' ? 'pick-up' : 'delivery'}</p>
              </Td>
              <Td>
                <span className="font-semibold">{o.shopName ?? '—'}</span>
                {o.sellerUsername && <p className="text-muted-foreground">@{o.sellerUsername}</p>}
              </Td>
              <Td>{o.buyerUsername ? `@${o.buyerUsername}` : '—'}</Td>
              <Td className="whitespace-nowrap font-semibold tabular-nums">{tzs(o.totalTzs)}</Td>
              <Td>
                <div className="flex flex-wrap gap-1">
                  <StatusBadge status={o.status} />
                  {o.flags.map((f) => <StatusBadge key={f} status={f} />)}
                </div>
              </Td>
              <Td className="text-muted-foreground">
                {o.billStatus ? statusLabel(`BILL_${o.billStatus}`) : '—'}
                {o.deliveryStatus && o.fulfilment === 'DELIVERY' ? ` · ${statusLabel(`DELIVERY_${o.deliveryStatus}`)}` : ''}
              </Td>
              <Td className="whitespace-nowrap text-muted-foreground">{ageSince(o.createdAt)} ago</Td>
            </LinkRow>
          ))}
        </tbody>
      </Table>

      {orders.hasNextPage && (
        <Button className="mt-4" variant="outline" disabled={orders.isFetchingNextPage} onClick={() => void orders.fetchNextPage()}>
          {orders.isFetchingNextPage ? 'Loading…' : 'Load more'}
        </Button>
      )}
    </section>
  );
}
