// The catalogue (App Flow §16.8–§16.10; BR-SH-01, 04, 05, Kidili K6b): Shops (products on sale, by
// category or search), one seller's products, the product page, a seller's shop card, and the
// seller's own products in My shop with pause, resume and delete.
import { type QueryClient, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api, call } from './client';
import { ApiError } from './errors';
import type { components } from './schema';
import type { ShopCategory } from './sellers';

export type Product = components['schemas']['Product'];
export type ShopProduct = components['schemas']['ShopProduct'];
export type MyProduct = components['schemas']['MyProduct'];
export type Shop = components['schemas']['Shop'];
export type ProductBody = components['schemas']['ProductDto'];

export const MAX_PRODUCT_NAME = 80;
export const MAX_PRODUCT_DESCRIPTION = 2000;
export const MAX_PRODUCT_PHOTOS = 10;
export const MAX_OPTIONS = 20;
export const MAX_OPTION_LABEL = 40;
export const MIN_PRICE = 100;
export const MAX_PRICE = 100_000_000;
export const MAX_STOCK = 100_000;

export const shopsKey = ['shops'] as const;
export const shopProductsKey = (category: ShopCategory | null, q: string, sellerId: string | null) =>
  ['shops', 'products', category, q, sellerId] as const;
export const productKey = (id: string) => ['shops', 'product', id] as const;
export const shopKey = (sellerId: string) => ['shops', 'shop', sellerId] as const;
export const myProductsKey = ['shops', 'mine'] as const;

export function useShopProducts({ category = null, q = '', sellerId = null }: {
  category?: ShopCategory | null; q?: string; sellerId?: string | null;
}) {
  return useInfiniteQuery({
    queryKey: shopProductsKey(category, q, sellerId),
    queryFn: ({ pageParam, signal }) => call(api.GET('/api/v1/shops/products', {
      params: { query: { category: category ?? undefined, q: q || undefined, sellerId: sellerId ?? undefined, cursor: pageParam, limit: 20 } },
      signal,
    })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

export function useMyProducts(enabled = true) {
  return useInfiniteQuery({
    queryKey: myProductsKey,
    queryFn: ({ pageParam, signal }) => call(api.GET('/api/v1/me/products', { params: { query: { cursor: pageParam, limit: 30 } }, signal })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled,
  });
}

export function useProduct(id: string) {
  return useQuery({
    queryKey: productKey(id),
    queryFn: ({ signal }) => call(api.GET('/api/v1/products/{id}', { params: { path: { id } }, signal })),
    enabled: !!id,
  });
}

/** A seller's shop card; null for someone who does not sell (404 SHOP_NOT_FOUND is not an error here). */
export function useShop(sellerId: string | undefined) {
  return useQuery({
    queryKey: shopKey(sellerId ?? ''),
    queryFn: async ({ signal }) => {
      try {
        return await call(api.GET('/api/v1/shops/{sellerId}', { params: { path: { sellerId: sellerId! } }, signal }));
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) return null;
        throw e;
      }
    },
    enabled: !!sellerId,
  });
}

/** After a change to a product: Shops, My shop and that product are fetched again. */
export function refreshShops(queryClient: QueryClient, productId?: string): void {
  void queryClient.invalidateQueries({ queryKey: shopsKey });
  if (productId) void queryClient.invalidateQueries({ queryKey: productKey(productId) });
}

export async function setProductPaused(queryClient: QueryClient, id: string, paused: boolean): Promise<void> {
  const path = paused ? '/api/v1/products/{id}/pause' : '/api/v1/products/{id}/resume';
  await call(api.POST(path, { params: { path: { id } } }));
  refreshShops(queryClient, id);
}

export async function deleteProduct(queryClient: QueryClient, id: string): Promise<void> {
  await call(api.DELETE('/api/v1/products/{id}', { params: { path: { id } } }));
  queryClient.removeQueries({ queryKey: productKey(id) });
  refreshShops(queryClient);
}

/** Whole shillings typed with or without separators ("45,000", "45 000") → 45000; null otherwise. */
export function toPrice(typed: string): number | null {
  const digits = typed.replace(/[\s,.]/g, '');
  if (!/^\d{1,9}$/.test(digits)) return null;
  const value = Number(digits);
  return value >= MIN_PRICE && value <= MAX_PRICE ? value : null;
}
