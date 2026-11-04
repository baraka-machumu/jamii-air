// Seller applications in the portal (App Flow §16.11; BR-SH-02/03, NFR-11, Kidili K6a): the list by
// state, one application with the NIDA number masked, and Show ID photo, which asks the server for
// a 5-minute link and is written to the audit log on every look. Approve, reject, suspend and
// reinstate are in `moderation.ts` with the other actions.
import { useInfiniteQuery, useMutation, useQuery, type UseInfiniteQueryResult, type UseQueryResult } from '@tanstack/react-query';
import { api, call } from '@/api/client';
import type { components } from '@/api/schema';

export type SellerApplicationItem = components['schemas']['AdminSellerApplicationItem'];
export type SellerApplication = components['schemas']['AdminSellerApplication'];
type SellerApplicationPage = components['schemas']['AdminSellerApplicationPage'];

export const APPLICATION_STATES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type ApplicationState = (typeof APPLICATION_STATES)[number];

/** An earlier application of the same person, as the detail lists them. */
export interface EarlierApplication { applicationId: string; status: string; shopName: string; reason: string | null; createdAt: string }

const CATEGORY_LABELS: Record<string, string> = {
  FASHION: 'Fashion', BEAUTY: 'Beauty', PHONES: 'Phones', ELECTRONICS: 'Electronics', HOME: 'Home', FOOD: 'Food',
  CRAFTS: 'Crafts', BOOKS: 'Books', KIDS: 'Kids', SPORTS: 'Sports', HEALTH: 'Health', OTHER: 'Other',
};
const NETWORK_LABELS: Record<string, string> = { MPESA: 'M-Pesa', MIXX: 'Mixx by Yas', AIRTEL_MONEY: 'Airtel Money' };

export const categoryLabel = (category: string): string => CATEGORY_LABELS[category] ?? category;
export const networkLabel = (network: string): string => NETWORK_LABELS[network] ?? network;

/** An account younger than this is flagged amber in the list: a new account is a reason to look closer. */
export const NEW_ACCOUNT_DAYS = 30;

export function isNewAccount(createdAt: string, now: number = Date.now()): boolean {
  return now - new Date(createdAt).getTime() < NEW_ACCOUNT_DAYS * 86_400_000;
}

export const applicationsKey = (state: ApplicationState) => ['admin', 'seller-applications', state] as const;
export const applicationKey = (id: string) => ['admin', 'seller-application', id] as const;
const PENDING_COUNT_PAGE = 50;

export function useSellerApplications(state: ApplicationState): UseInfiniteQueryResult<SellerApplicationItem[]> {
  return useInfiniteQuery({
    queryKey: applicationsKey(state),
    queryFn: ({ pageParam }) => call(api.GET('/api/v1/admin/seller-applications', {
      params: { query: { status: state, limit: 25, ...(pageParam ? { cursor: pageParam } : {}) } },
    })),
    initialPageParam: '',
    getNextPageParam: (page: SellerApplicationPage) => page.nextCursor ?? undefined,
    select: (data) => data.pages.flatMap((page) => page.items),
  });
}

/** The sidebar's count: one page of pending applications, "50+" past that. */
export function usePendingApplications(): UseQueryResult<string | null> {
  return useQuery({
    queryKey: ['admin', 'seller-applications', 'pending-count'],
    queryFn: () => call(api.GET('/api/v1/admin/seller-applications', { params: { query: { status: 'PENDING', limit: PENDING_COUNT_PAGE } } })),
    select: (page) => (page.items.length === 0 ? null : page.nextCursor ? `${PENDING_COUNT_PAGE}+` : String(page.items.length)),
    refetchInterval: 60_000,
  });
}

export function useSellerApplication(id: string): UseQueryResult<SellerApplication> {
  return useQuery({
    queryKey: applicationKey(id),
    queryFn: () => call(api.GET('/api/v1/admin/seller-applications/{id}', { params: { path: { id } } })),
  });
}

/** Show ID photo: a fresh short-lived link each time; the server logs every look (NFR-11). */
export function useShowIdPhoto(id: string) {
  return useMutation({
    mutationFn: () => call(api.POST('/api/v1/admin/seller-applications/{id}/id-photo', { params: { path: { id } } })),
  });
}
