// The Lipa merchant login's answers (Kidili K6a.2): signed in, refused, unavailable.
import type { AppConfig } from '../../config/app-config.js';
import { msisdnOf, payoutNetworkOf } from '../../modules/sellers/sellers.service.js';
import { LipaMerchantClient, LipaUnavailableError } from './lipa-merchant.client.js';

const URL = 'http://lipa.test/lipa/login';
const client = (url: string | null = URL) => new LipaMerchantClient({ lipa: { merchantAuthUrl: url } } as AppConfig);

/** The sample answer Lipa gave for a real login, with its token cut. */
const SIGNED_IN = {
  Message: 'Login successful', Status: 0, Error: false,
  Data: {
    id: 6, first_name: 'THERESIA', middle_name: 'JOHN', last_name: 'NGASSA', email: null, phone_number: '255738045347',
    otp_fsp_id: '505', jamii_no: '19980623141300000111', contact_person: 'THERESIA JOHN NGASSA', cash_out_fsp_name: 'T-PESA',
    cash_out_client_name: 'THERESIA NGASSA', cash_out_fsp_type: 'MNOs', address: '--', has_device: false,
    cashout_client_no: '255738045347', wallet_fsp_id: '505', business_city: null, lipa_display_name: 'TJ NAFAKA',
    tin: '151017291', token: 'eyJ6565655',
  },
};

function answer(status: number, body: unknown) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(text, { status }));
}

describe('LipaMerchantClient', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reads a signed-in merchant and sends only the code and password', async () => {
    answer(200, SIGNED_IN);
    expect(await client().login('30400227', 'secret')).toEqual({
      displayName: 'TJ NAFAKA', legalName: 'THERESIA JOHN NGASSA', nida: '19980623141300000111', tin: '151017291',
      phoneNumber: '255738045347', cashOutNumber: '255738045347', cashOutProvider: 'T-PESA', cashOutProviderType: 'MNOs', city: null,
    });
    const [url, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(url).toBe(URL);
    expect(JSON.parse(init!.body as string)).toEqual({ LipaCode: '30400227', Passphrase: 'secret' });
  });

  it('drops a NIDA number that is not 20 digits, and a missing middle name', async () => {
    answer(200, { ...SIGNED_IN, Data: { ...SIGNED_IN.Data, jamii_no: '1998-06', middle_name: null } });
    expect(await client().login('30400227', 'secret')).toMatchObject({ nida: null, legalName: 'THERESIA NGASSA' });
  });

  it('is refused (null) when Lipa says no, whatever the HTTP status below 500', async () => {
    // Lipa's real answer to a wrong password or an unknown code (seen live, 2026-11-18).
    answer(400, {
      Message: 'Incorrect LipaCode or passphrase. Please check and try again.',
      Status: 1,
      Data: [],
      Error: true,
      ErrorCode: 'UNK-5031',
    });
    expect(await client().login('30400227', 'wrong')).toBeNull();
    answer(200, { Message: 'Invalid credentials', Status: 1, Data: null, Error: true });
    expect(await client().login('30400227', 'wrong')).toBeNull();
    answer(401, { Message: 'Unauthorized', Status: 401, Error: true });
    expect(await client().login('30400227', 'wrong')).toBeNull();
  });

  it('is unavailable on a 5xx, an answer that is not Lipa JSON, no answer, or no URL', async () => {
    answer(502, '<html>Bad Gateway</html>');
    await expect(client().login('1', 'x')).rejects.toBeInstanceOf(LipaUnavailableError);
    answer(200, '<html>login page</html>');
    await expect(client().login('1', 'x')).rejects.toBeInstanceOf(LipaUnavailableError);
    answer(200, { hello: 'world' });
    await expect(client().login('1', 'x')).rejects.toBeInstanceOf(LipaUnavailableError);
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
    await expect(client().login('1', 'x')).rejects.toBeInstanceOf(LipaUnavailableError);
    await expect(client(null).login('1', 'x')).rejects.toBeInstanceOf(LipaUnavailableError);
  });
});

describe('what Apply to sell suggests from Lipa', () => {
  it('maps cash-out providers Kidili pays to, and nothing else', () => {
    expect(payoutNetworkOf('M-PESA')).toBe('MPESA');
    expect(payoutNetworkOf('Vodacom M-Pesa')).toBe('MPESA');
    expect(payoutNetworkOf('TIGO PESA')).toBe('MIXX');
    expect(payoutNetworkOf('Mixx by Yas')).toBe('MIXX');
    expect(payoutNetworkOf('AIRTEL MONEY')).toBe('AIRTEL_MONEY');
    expect(payoutNetworkOf('T-PESA')).toBeNull();
    expect(payoutNetworkOf('HALOPESA')).toBeNull();
    expect(payoutNetworkOf(null)).toBeNull();
  });

  it('reads Tanzanian mobile numbers', () => {
    expect(msisdnOf('255738045347')).toBe('+255738045347');
    expect(msisdnOf('0712 345 678')).toBe('+255712345678');
    expect(msisdnOf('255221234567')).toBeNull();
    expect(msisdnOf(null)).toBeNull();
  });
});
