// Payment settings (Schema §33): a super-admin sees what is in force, allows a refused callback address
// without dropping the ones already allowed, and saves with a reason. A moderator is not offered the page.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';
import { useSession } from '@/stores/session';
import { renderAt } from '@/test/render';

const superAdmin = { id: 'a1', email: 'boss@jamiiair.test', displayName: 'Zawadi', role: 'SUPER_ADMIN' as const };
const moderator = { id: 'a2', email: 'moda@jamiiair.test', displayName: 'Moda', role: 'MODERATOR' as const };

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const settings = (overrides: Record<string, unknown> = {}) => ({
  provider: 'jamii',
  effective: { callbackAllowedIps: ['10.26.203.99'], gatewayTimeoutMs: 15000, pushWaitSeconds: 180 },
  portal: { callbackAllowedIps: [], gatewayTimeoutMs: null, pushWaitSeconds: null },
  serverDefaults: { callbackAllowedIps: ['10.26.203.99'], gatewayTimeoutMs: 15000, pushWaitSeconds: 180 },
  updatedAt: null,
  updatedByName: null,
  refusedCallbackSources: [{ ip: '41.59.225.34', at: '2026-12-02T07:37:00Z' }],
  ...overrides,
});

let sent: { method: string; path: string; body: unknown }[];

function server(reply: (path: string, method: string, body: unknown) => Response) {
  sent = [];
  global.fetch = vi.fn(async (input: Request | string) => {
    const request = typeof input === 'string' ? new Request(input) : input;
    const url = new URL(request.url, 'http://portal.test');
    if (url.pathname === '/api/v1/admin/auth/refresh') {
      return json(200, { accessToken: 'token-1', expiresIn: 900, admin: useSession.getState().admin });
    }
    const raw = request.method === 'GET' ? null : await request.text();
    const body = raw ? (JSON.parse(raw) as unknown) : null;
    sent.push({ method: request.method, path: url.pathname, body });
    return reply(url.pathname, request.method, body);
  }) as unknown as typeof fetch;
}

const signIn = (admin: typeof superAdmin | typeof moderator) =>
  useSession.setState({ status: 'signedIn', accessToken: 'token-1', admin, startedAt: Date.now(), notice: null });

beforeEach(() => signIn(superAdmin));
afterEach(() => vi.restoreAllMocks());

describe('payment settings', () => {
  it('allows a refused address next to the server’s and saves with a reason', async () => {
    const user = userEvent.setup();
    server((path, method, body) => {
      if (path === '/api/v1/admin/payment-settings' && method === 'PUT') {
        const b = body as { callbackAllowedIps: string[]; gatewayTimeoutMs: number | null; pushWaitSeconds: number | null };
        return json(200, settings({ portal: b, effective: { callbackAllowedIps: b.callbackAllowedIps, gatewayTimeoutMs: b.gatewayTimeoutMs, pushWaitSeconds: 180 },
          updatedAt: '2026-12-02T08:00:00Z', updatedByName: 'Zawadi' }));
      }
      if (path === '/api/v1/admin/payment-settings') return json(200, settings());
      return json(200, { items: [], nextCursor: null });
    });
    renderAt(<App />, '/payment-settings');

    expect(await screen.findByText('41.59.225.34')).toBeInTheDocument();
    expect(screen.getByText(/Now in force: 10\.26\.203\.99/)).toBeInTheDocument();
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Allow' }));
    expect(screen.getByLabelText('Addresses set here')).toHaveValue('10.26.203.99\n41.59.225.34');
    expect(screen.getByRole('button', { name: 'In the list' })).toBeDisabled();

    await user.type(screen.getByLabelText('Wait for the gateway’s answer (seconds)'), '3');
    expect(screen.getByText('A whole number from 5 to 60, or empty.')).toBeInTheDocument();
    expect(save).toBeDisabled();
    await user.clear(screen.getByLabelText('Wait for the gateway’s answer (seconds)'));
    await user.type(screen.getByLabelText('Wait for the gateway’s answer (seconds)'), '30');

    await user.click(save);
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText('Reason'), 'The gateway calls from a new address');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(sent.find((s) => s.method === 'PUT')?.body).toEqual({
      callbackAllowedIps: ['10.26.203.99', '41.59.225.34'], gatewayTimeoutMs: 30000, pushWaitSeconds: null,
      note: 'The gateway calls from a new address',
    }));
    expect(await screen.findByText(/Last changed .* by Zawadi/)).toBeInTheDocument();
  });

  it('rejects something that is not an address before sending', async () => {
    const user = userEvent.setup();
    server(() => json(200, settings({ refusedCallbackSources: [] })));
    renderAt(<App />, '/payment-settings');
    await user.type(await screen.findByLabelText('Addresses set here'), 'gateway.example');
    expect(screen.getByText('“gateway.example” is not an IP address.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(screen.getByText('None refused in the last week.')).toBeInTheDocument();
  });

  it('is not in a moderator’s menu', async () => {
    signIn(moderator);
    server(() => json(200, { items: [], nextCursor: null }));
    renderAt(<App />, '/');
    expect(await screen.findByRole('link', { name: /Audit log/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Payment settings/ })).not.toBeInTheDocument();
  });
});
