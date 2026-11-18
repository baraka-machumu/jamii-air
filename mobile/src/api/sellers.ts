// Sellers (App Flow §16.9; BR-SH-02/03, Kidili K6a, K6a.2): where you stand — your shop once
// approved, and your latest application — applying to sell (first signing in to your Lipa merchant
// account), and My shop's settings (one delivery fee per shop order and pick-up, Q-K5). The NIDA
// number is sent once, or taken from Lipa, and never comes back (NFR-11); the Lipa password is sent
// once and kept nowhere.
import { type QueryClient, useQuery } from '@tanstack/react-query';
import { api, call } from './client';
import type { components } from './schema';

export type MySeller = components['schemas']['MySeller'];
export type MyShop = components['schemas']['MyShop'];
export type SellerApplication = components['schemas']['SellerApplicationDto'];
export type MerchantCheck = components['schemas']['MerchantCheck'];

export const SHOP_CATEGORIES = [
  'FASHION', 'BEAUTY', 'PHONES', 'ELECTRONICS', 'HOME', 'FOOD', 'CRAFTS', 'BOOKS', 'KIDS', 'SPORTS', 'HEALTH', 'OTHER',
] as const;
export type ShopCategory = (typeof SHOP_CATEGORIES)[number];
export const PAYOUT_NETWORKS = ['MPESA', 'MIXX', 'AIRTEL_MONEY'] as const;
export type PayoutNetwork = (typeof PAYOUT_NETWORKS)[number];
/** Brand names, the same in every language (BR-SH-08). */
export const NETWORK_NAME: Record<PayoutNetwork, string> = { MPESA: 'M-Pesa', MIXX: 'Mixx by Yas', AIRTEL_MONEY: 'Airtel Money' };

export const MAX_SHOP_NAME = 60;
export const MAX_SHOP_ABOUT = 300;
export const MAX_REGION = 40;
export const MAX_LEGAL_NAME = 100;
export const MAX_DELIVERY_FEE = 1_000_000;

export const mySellerKey = ['seller', 'mine'] as const;

export function useMySeller(enabled = true) {
  return useQuery({
    queryKey: mySellerKey,
    queryFn: ({ signal }) => call(api.GET('/api/v1/me/seller', { signal })),
    enabled,
  });
}

/** Apply to sell, step one: sign in to your Lipa merchant account; what the form starts from. */
export function checkMerchant(lipaCode: string, passphrase: string): Promise<MerchantCheck> {
  return call(api.POST('/api/v1/sellers/merchant-check', { body: { lipaCode, passphrase } }));
}

export async function applyToSell(queryClient: QueryClient, body: SellerApplication): Promise<MySeller> {
  const state = await call(api.POST('/api/v1/sellers/applications', { body }));
  queryClient.setQueryData(mySellerKey, state);
  return state;
}

export async function updateShop(queryClient: QueryClient, patch: { deliveryFeeTzs?: number; offersPickup?: boolean }): Promise<void> {
  const saved = await call(api.PATCH('/api/v1/me/seller', { body: patch }));
  queryClient.setQueryData<MySeller>(mySellerKey, (state) => state?.shop ? { ...state, shop: { ...state.shop, ...saved } } : state);
}

/**
 * A Tanzanian mobile number as the API takes it: "0712 345 678", "712345678", "255712345678" and
 * "+255 712 345 678" are all +255712345678. Null when it is not one (06x and 07x only).
 */
export function toMsisdn(typed: string): string | null {
  const digits = typed.replace(/\D/g, '');
  const local = digits.startsWith('255') ? digits.slice(3) : digits.startsWith('0') ? digits.slice(1) : digits;
  return /^[67]\d{8}$/.test(local) ? `+255${local}` : null;
}

/** A Lipa merchant code as typed ("304 002 27" too): its digits, or null when it is not 3–20 digits. */
export function toLipaCode(typed: string): string | null {
  const digits = typed.replace(/[\s-]/g, '');
  return /^\d{3,20}$/.test(digits) ? digits : null;
}

/** "+255712345678" → "0712 345 678", the way people write their own number. */
export function localPhone(msisdn: string): string {
  const local = msisdn.replace(/^\+255/, '0');
  return local.length === 10 ? `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}` : local;
}

/** The 20 digits of a NIDA number, however it was typed (with or without dashes); null otherwise. */
export function toNida(typed: string): string | null {
  const digits = typed.replace(/[\s-]/g, '');
  return /^\d{20}$/.test(digits) ? digits : null;
}
