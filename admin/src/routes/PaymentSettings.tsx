// Payment settings (owner, 2026-12-02; Schema §33). Super-admin only. Where the gateway's payment
// callbacks may come from, how long Kidili waits for the gateway to answer, and how long a PIN prompt is
// waited for. Empty means the server's own. Callbacks refused for their address are listed with
// **Allow**, so a gateway that moves to a new address is fixed here rather than in the server's files.
// Every change asks for a reason and is in the audit log; it is in force within 30 seconds.
import { useState } from 'react';
import {
  looksLikeAddress, parseAddresses, type PaymentSettings as Settings, usePaymentSettings, useUpdatePaymentSettings,
} from '@/api/paymentSettings';
import { ErrorBanner } from '@/components/ErrorBanner';
import { Field } from '@/components/Field';
import { NoteDialog } from '@/components/NoteDialog';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, Td, Th } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { when } from '@/lib/moderation-labels';
import { showToast } from '@/lib/toast';

interface Draft { addresses: string; timeoutS: string; waitS: string }

const fromSettings = (s: Settings): Draft => ({
  addresses: s.portal.callbackAllowedIps.join('\n'),
  timeoutS: s.portal.gatewayTimeoutMs == null ? '' : String(s.portal.gatewayTimeoutMs / 1000),
  waitS: s.portal.pushWaitSeconds == null ? '' : String(s.portal.pushWaitSeconds),
});

/** Empty = the server's own (null); otherwise a whole number within the range, or an error. */
function wholeIn(text: string, min: number, max: number): { value: number | null; error?: string } {
  if (!text.trim()) return { value: null };
  const n = Number(text);
  if (!Number.isInteger(n) || n < min || n > max) return { value: null, error: `A whole number from ${min} to ${max}, or empty.` };
  return { value: n };
}

export default function PaymentSettings() {
  const settings = usePaymentSettings();
  if (settings.isError) return <ErrorBanner error={settings.error} onRetry={() => void settings.refetch()} />;
  if (!settings.data) return <p className="text-muted-foreground">Loading…</p>;
  // A save by another admin starts the form again from what is now saved.
  return <SettingsForm key={settings.data.updatedAt ?? 'server'} s={settings.data} />;
}

function SettingsForm({ s }: { s: Settings }) {
  const update = useUpdatePaymentSettings();
  const [draft, setDraft] = useState<Draft>(() => fromSettings(s));
  const [confirming, setConfirming] = useState(false);

  const addresses = parseAddresses(draft.addresses);
  const badAddress = addresses.find((a) => !looksLikeAddress(a));
  const addressError = badAddress ? `“${badAddress}” is not an IP address.` : addresses.length > 20 ? 'At most 20 addresses.' : undefined;
  const timeout = wholeIn(draft.timeoutS, 5, 60);
  const wait = wholeIn(draft.waitS, 60, 600);
  const invalid = !!(addressError || timeout.error || wait.error);
  const changed = JSON.stringify(draft) !== JSON.stringify(fromSettings(s));

  /** Allowing a refused address keeps the ones in force: the portal's list replaces the server's. */
  const allow = (ip: string) => {
    const base = addresses.length ? addresses : s.serverDefaults.callbackAllowedIps;
    if (!base.includes(ip)) setDraft({ ...draft, addresses: [...base, ip].join('\n') });
  };

  return (
    <section className="space-y-4">
      <PageHeader
        title="Payment settings"
        description="Where the payment gateway may call back from, and how long Kidili waits. Changes are in force within 30 seconds."
      />
      {s.provider !== 'jamii' && (
        <p role="status" className="rounded-lg border border-border bg-muted px-3 py-2">
          Payments here use the {s.provider === 'fake' ? 'test provider: no money moves and' : 'setting off:'} these settings have no effect until the real gateway is on.
        </p>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Callback addresses</CardTitle>
          <CardDescription>
            The gateway tells Kidili a payment went through by calling from these addresses. A call from any
            other address is refused, even when correctly signed. Now in force: {s.effective.callbackAllowedIps.join(', ') || 'none'}.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-1.5">
          <label htmlFor="callback-addresses" className="block font-medium">Addresses set here</label>
          <Textarea
            id="callback-addresses"
            value={draft.addresses}
            aria-invalid={!!addressError}
            aria-describedby="callback-addresses-hint"
            placeholder={s.serverDefaults.callbackAllowedIps.join('\n')}
            onChange={(e) => setDraft({ ...draft, addresses: e.target.value })}
          />
          <p id="callback-addresses-hint" className="text-muted-foreground">
            One per line. This list replaces the server’s ({s.serverDefaults.callbackAllowedIps.join(', ') || 'none'}); leave it empty to use the server’s.
          </p>
          {addressError && <p role="alert" className="text-destructive">{addressError}</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Refused callbacks</CardTitle>
          <CardDescription>
            Calls refused in the last week because of the address they came from. If the gateway has moved,
            its new address is here: allow it, then save. A payment refused this way is still found when the
            buyer taps <em>I’ve paid: check now</em>, and before its order would be cancelled.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {s.refusedCallbackSources.length === 0 ? (
            <p className="text-muted-foreground">None refused in the last week.</p>
          ) : (
            <Table>
              <thead><tr><Th>Address</Th><Th>Last refused</Th><Th><span className="sr-only">Actions</span></Th></tr></thead>
              <tbody>
                {s.refusedCallbackSources.map((r) => {
                  const listed = (addresses.length ? addresses : s.serverDefaults.callbackAllowedIps).includes(r.ip);
                  return (
                    <tr key={r.ip}>
                      <Td><code className="font-mono">{r.ip}</code></Td>
                      <Td className="text-muted-foreground">{when(r.at)}</Td>
                      <Td className="text-right">
                        <Button size="sm" variant="outline" disabled={listed} onClick={() => allow(r.ip)}>
                          {listed ? 'In the list' : 'Allow'}
                        </Button>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Waiting</CardTitle>
          <CardDescription>
            Kidili’s own waits. The gateway has its own limit for reaching the mobile network (its
            <em> timeout of 5000ms exceeded</em>); only the gateway team can change that one.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field
            id="gateway-timeout"
            label="Wait for the gateway’s answer (seconds)"
            inputMode="numeric"
            value={draft.timeoutS}
            placeholder={String(s.serverDefaults.gatewayTimeoutMs / 1000)}
            error={timeout.error}
            hint={`5 to 60. Now ${s.effective.gatewayTimeoutMs / 1000} s. Empty: the server’s ${s.serverDefaults.gatewayTimeoutMs / 1000} s.`}
            onChange={(e) => setDraft({ ...draft, timeoutS: e.target.value })}
          />
          <Field
            id="push-wait"
            label="Wait for the buyer’s PIN (seconds)"
            inputMode="numeric"
            value={draft.waitS}
            placeholder={String(s.serverDefaults.pushWaitSeconds)}
            error={wait.error}
            hint={`60 to 600. Now ${s.effective.pushWaitSeconds} s. Empty: the server’s ${s.serverDefaults.pushWaitSeconds} s.`}
            onChange={(e) => setDraft({ ...draft, waitS: e.target.value })}
          />
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-end gap-3">
        {s.updatedAt && (
          <p className="mr-auto text-muted-foreground">Last changed {when(s.updatedAt)}{s.updatedByName && <> by {s.updatedByName}</>}.</p>
        )}
        <Button variant="outline" disabled={!changed || update.isPending} onClick={() => setDraft(fromSettings(s))}>Undo changes</Button>
        <Button disabled={!changed || invalid || update.isPending} onClick={() => setConfirming(true)}>Save</Button>
      </div>

      {confirming && (
        <NoteDialog
          title="Save payment settings"
          description="In force within 30 seconds, for every payment."
          confirmLabel="Save"
          pending={update.isPending}
          error={update.error}
          onClose={() => { setConfirming(false); update.reset(); }}
          onConfirm={({ note }) => update.mutate(
            { callbackAllowedIps: addresses, gatewayTimeoutMs: timeout.value === null ? null : timeout.value * 1000, pushWaitSeconds: wait.value, note },
            {
              onSuccess: (saved) => { setConfirming(false); setDraft(fromSettings(saved)); showToast('Payment settings saved'); },
            },
          )}
        />
      )}
    </section>
  );
}
