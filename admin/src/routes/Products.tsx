// Products (App Flow §16.11; BR-SH-15, Kidili K6b): every product in Shops, newest first, searched by
// the product's or shop's name or the seller's username, and filtered to the hidden ones, the
// reported ones or the ones the seller deleted. The open-reports column says which needs a look.
import { useState } from 'react';
import { Link } from 'react-router';
import { DEFAULT_PRODUCT_FILTERS, filterLabel, PRODUCT_FILTERS, type ProductCover, type ProductFilters, productState, tzs, useProducts } from '@/api/products';
import { categoryLabel } from '@/api/sellers';
import { useDebounced } from '@/api/users';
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

      <FilterBar>
        <FilterField id="product-search" label="Search" grow>
          <Input id="product-search" type="search" value={typed} placeholder="Product, shop or seller username"
            onChange={(event) => setTyped(event.target.value)} />
        </FilterField>
        <FilterField id="product-filter" label="Show">
          <Select id="product-filter" value={filter}
            onChange={(event) => setFilter(event.target.value as ProductFilters['filter'])}>
            <option value="ANY">Everything not deleted</option>
            {PRODUCT_FILTERS.map((option) => <option key={option} value={option}>{filterLabel(option)}</option>)}
          </Select>
        </FilterField>
      </FilterBar>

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
              <LinkRow key={p.productId} to={`/products/${p.productId}`}>
                <Td>
                  <div className="flex items-center gap-3">
                    {/* A thumbnail is small enough to show without the blur; the page blurs the full photos. */}
                    <Avatar src={cover?.thumbUrl} name={p.name} size="md" />
                    <div className="min-w-0">
                      <Link to={`/products/${p.productId}`} className="font-display font-bold text-foreground underline-offset-4 hover:text-primary hover:underline">
                        {p.name}
                      </Link>
                      <p className="text-muted-foreground">{categoryLabel(p.category)}</p>
                    </div>
                  </div>
                </Td>
                <Td>
                  <span className="font-semibold">{p.shopName}</span>
                  <p className="text-muted-foreground">
                    <Link to={`/users/${p.sellerId}`} className="underline-offset-4 hover:text-primary hover:underline">@{p.sellerUsername}</Link>
                    {p.sellerSuspended && <StatusBadge className="ml-2" status="SUSPENDED" />}
                  </p>
                </Td>
                <Td className="whitespace-nowrap font-semibold tabular-nums">{tzs(p.priceTzs)}</Td>
                <Td><StatusBadge status={productState(p)} /></Td>
                <Td className="tabular-nums">
                  {p.openReports > 0 ? <span className="font-bold text-destructive">{count(p.openReports)}</span> : <span className="text-muted-foreground">—</span>}
                </Td>
                <Td className="whitespace-nowrap text-muted-foreground">{ageSince(p.createdAt)} ago</Td>
              </LinkRow>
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
