// Products in the portal (App Flow §16.11, BR-SH-15; Kidili K6b): every product, newest first,
// searched by product, shop or seller and filtered (hidden, reported, deleted), and one product in
// any state with its photos, options, shop, open reports and history. Hide and unhide are in
// `moderation.ts`.
import { useInfiniteQuery, useQuery, type UseInfiniteQueryResult, type UseQueryResult } from '@tanstack/react-query';
import { api, call } from '@/api/client';
import type { components } from '@/api/schema';

export type ProductItem = components['schemas']['AdminProductItem'];
export type ProductDetail = components['schemas']['AdminProduct'];
type ProductPage = components['schemas']['AdminProductPage'];

export const PRODUCT_FILTERS = ['HIDDEN', 'REPORTED', 'DELETED'] as const;
export type ProductFilter = (typeof PRODUCT_FILTERS)[number];

export interface ProductFilters {
  q: string;
  filter: ProductFilter | 'ANY';
}

export const DEFAULT_PRODUCT_FILTERS: ProductFilters = { q: '', filter: 'ANY' };

const FILTER_LABELS: Record<ProductFilter, string> = { HIDDEN: 'Hidden by an admin', REPORTED: 'With open reports', DELETED: 'Deleted by the seller' };
export const filterLabel = (filter: ProductFilter): string => FILTER_LABELS[filter];

/** "TSh 45,000": whole shillings (BR-SH-16). */
export const tzs = (amount: number): string => `TSh ${Math.round(amount).toLocaleString('en-US')}`;

export interface ProductCover { feedUrl?: string | null; thumbUrl?: string | null }
export interface ProductPhoto { id: string; status: string; feedUrl?: string | null; thumbUrl?: string | null }
export interface ProductOption { id: string; label: string | null; stock: number }

export const productsKey = (filters: ProductFilters) => ['admin', 'products', filters.q, filters.filter] as const;
export const productKey = (id: string) => ['admin', 'product', id] as const;

export function useProducts(filters: ProductFilters): UseInfiniteQueryResult<ProductItem[]> {
  return useInfiniteQuery({
    queryKey: productsKey(filters),
    queryFn: ({ pageParam }) => call(api.GET('/api/v1/admin/products', {
      params: {
        query: {
          limit: 25,
          ...(pageParam ? { cursor: pageParam } : {}),
          ...(filters.q ? { q: filters.q } : {}),
          ...(filters.filter === 'ANY' ? {} : { filter: filters.filter }),
        },
      },
    })),
    initialPageParam: '',
    getNextPageParam: (page: ProductPage) => page.nextCursor ?? undefined,
    select: (data) => data.pages.flatMap((page) => page.items),
  });
}

export function useProduct(id: string): UseQueryResult<ProductDetail> {
  return useQuery({
    queryKey: productKey(id),
    queryFn: () => call(api.GET('/api/v1/admin/products/{id}', { params: { path: { id } } })),
  });
}

/** What a buyer sees of it, in one word for its badge. */
export function productState(p: { status: string; hiddenAt: string | null }): string {
  if (p.status === 'DELETED') return 'DELETED';
  if (p.hiddenAt) return 'HIDDEN';
  return p.status === 'PAUSED' ? 'PAUSED' : 'ON_SALE';
}
