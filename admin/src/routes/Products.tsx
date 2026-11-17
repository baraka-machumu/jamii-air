// Products (App Flow §16.11; BR-SH-15, Kidili K6b): every product in Shops, newest first, searched by
// the product's or shop's name or the seller's username, and filtered to the hidden ones, the
// reported ones or the ones the seller deleted. The open-reports column says which needs a look.
import { useState } from 'react';
import { Link } from 'react-router';
import { DEFAULT_PRODUCT_FILTERS, filterLabel, PRODUCT_FILTERS, type ProductCover, type ProductFilters, productState, tzs, useProducts } from '@/api/products';
import { categoryLabel } from '@/api/sellers';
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

const COLUMNS = 6;

export default function Products() {
  const [typed, setTyped] = useState(DEFAULT_PRODUCT_FILTERS.q);
  const [filter, setFilter] = useState<ProductFilters['filter']>(DEFAULT_PRODUCT_FILTERS.filter);
  const q = useDebounced(typed.trim());
  const products = useProducts({ q, filter });
  const rows = products.data ?? [];

  return (
    <section>
      <PageHeader
        title="Products"
        description="What approved sellers list in Shops. Hide a product that breaks the rules; the seller sees your note as the reason. Suspending the seller hides all of their products."
      />

      <div className="mt-3 flex flex-wrap items-end gap-3">
        <div className="min-w-64 flex-1">
          <label htmlFor="product-search" className="block text-muted-foreground">Search</label>
          <Input id="product-search" className="mt-1" type="search" value={typed} placeholder="Product, shop or seller username"
            onChange={(event) => setTyped(event.target.value)} />
        </div>
        <div>
          <label htmlFor="product-filter" className="block text-muted-foreground">Show</label>
          <Select id="product-filter" className="mt-1" value={filter}
            onChange={(event) => setFilter(event.target.value as ProductFilters['filter'])}>
            <option value="ANY">Everything not deleted</option>
            {PRODUCT_FILTERS.map((option) => <option key={option} value={option}>{filterLabel(option)}</option>)}
          </Select>
        </div>
      </div>

      {products.isError && <ErrorBanner error={products.error} onRetry={() => void products.refetch()} />}

      <Table className="mt-4">
        <thead>
          <tr><Th>Product</Th><Th>Shop</Th><Th>Price</Th><Th>State</Th><Th>Open reports</Th><Th>Listed</Th></tr>
        </thead>
        <tbody>
          {products.isPending && <SkeletonRows columns={COLUMNS} />}
          {!products.isPending && !rows.length && (
            <tr><Td colSpan={COLUMNS} className="py-10 text-center text-muted-foreground">
              {q ? `No product matches “${q}”.` : filter === 'ANY' ? 'No products yet.' : 'None.'}
            </Td></tr>
          )}
          {rows.map((p) => {
            const cover = p.cover as ProductCover | null;
            return (
              <tr key={p.productId} className="focus-within:bg-secondary/60 hover:bg-secondary/40">
                <Td>
                  <Link to={`/products/${p.productId}`} className="flex items-center gap-2 text-primary underline-offset-4 hover:underline">
                    {/* A thumbnail is small enough to show without the blur; the page blurs the full photos. */}
                    {cover?.thumbUrl
                      ? <img src={cover.thumbUrl} alt="" className="size-8 rounded-md object-cover" />
                      : <span className="size-8 rounded-md bg-secondary" aria-hidden="true" />}
                    <span className="font-medium">{p.name}</span>
                  </Link>
                  <p className="ml-10 text-muted-foreground">{categoryLabel(p.category)}</p>
                </Td>
                <Td>
                  <span>{p.shopName}</span>
                  <p className="text-muted-foreground">
                    <Link to={`/users/${p.sellerId}`} className="text-primary underline-offset-4 hover:underline">@{p.sellerUsername}</Link>
                    {p.sellerSuspended && <StatusBadge className="ml-2" status="SUSPENDED" />}
                  </p>
                </Td>
                <Td className="whitespace-nowrap tabular-nums">{tzs(p.priceTzs)}</Td>
                <Td><StatusBadge status={productState(p)} /></Td>
                <Td className="tabular-nums">
                  {p.openReports > 0 ? <span className="font-medium">{count(p.openReports)}</span> : <span className="text-muted-foreground">—</span>}
                </Td>
                <Td className="whitespace-nowrap text-muted-foreground">{ageSince(p.createdAt)} ago</Td>
              </tr>
            );
          })}
        </tbody>
      </Table>

      {products.hasNextPage && (
        <Button className="mt-4" variant="outline" disabled={products.isFetchingNextPage} onClick={() => void products.fetchNextPage()}>
          {products.isFetchingNextPage ? 'Loading…' : 'Load more'}
        </Button>
      )}
    </section>
  );
}
