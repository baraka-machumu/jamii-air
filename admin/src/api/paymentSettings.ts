// Payment settings (owner, 2026-12-02; Schema §33). Super-admin only, and the API enforces that.
import { useMutation, useQuery, useQueryClient, type UseMutationResult, type UseQueryResult } from '@tanstack/react-query';
import { api, call } from '@/api/client';
import type { components } from '@/api/schema';

export type PaymentSettings = components['schemas']['AdminPaymentSettings'];
export type UpdatePaymentSettings = components['schemas']['UpdatePaymentSettingsDto'];

export const paymentSettingsKey = ['admin', 'payment-settings'] as const;

export function usePaymentSettings(): UseQueryResult<PaymentSettings> {
  return useQuery({
    queryKey: paymentSettingsKey,
    queryFn: () => call(api.GET('/api/v1/admin/payment-settings')),
    // The refused-callback list changes while the page is open (the gateway calls when buyers pay).
    refetchInterval: 30_000,
  });
}

export function useUpdatePaymentSettings(): UseMutationResult<PaymentSettings, unknown, UpdatePaymentSettings> {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdatePaymentSettings) => call(api.PUT('/api/v1/admin/payment-settings', { body })),
    onSuccess: (data) => queries.setQueryData(paymentSettingsKey, data),
  });
}

/** One address per line or comma; blank lines dropped. */
export function parseAddresses(text: string): string[] {
  return text.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
}

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
/** A rough check so a typo is caught before the round trip; the API has the last word. */
export function looksLikeAddress(s: string): boolean {
  return IPV4.test(s) || (/^[0-9a-f:]+$/i.test(s) && s.includes(':'));
}
