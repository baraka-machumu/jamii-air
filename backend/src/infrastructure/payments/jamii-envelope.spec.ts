// The envelope against the ordering platform's PHP (integration §3.3, tracker P2.1). The fixture
// php-callback.json was made by scripts/payments/php-envelope.php with the test keys in
// test/fixtures/jamii; the other direction runs when ORDERING_BACKEND_DIR names the ordering repo's
// backend folder and `php` is on the PATH.
import { execFileSync } from 'node:child_process';
import { createPrivateKey, createPublicKey } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readCallback, normaliseMsisdn } from './callback-fields.js';
import { canonicalJson, checksum, openPacket, PacketError, safeEqual, sealPacket, signature, withChecksum } from './jamii-envelope.js';

const FIXTURES = join(import.meta.dirname, '..', '..', '..', 'test', 'fixtures', 'jamii');
const pem = (name: string) => readFileSync(join(FIXTURES, name), 'utf8');
const SECRET = 'test-callback-secret-0123456789abcdef0123';

const callbackPrivate = createPrivateKey(pem('callback-test-private.pem'));
const callbackPublic = createPublicKey(pem('callback-test-public.pem'));
const gatewayPrivate = createPrivateKey(pem('gateway-test-private.pem'));
const keys = new Map([['kidili-callback-test', callbackPrivate]]);

describe('canonical JSON and checksum', () => {
  it('sorts keys recursively, keeps array order, escapes neither slashes nor non-ASCII', () => {
    expect(canonicalJson({ b: 1, a: { d: [3, { z: 1, y: 2 }], c: 'http://x/y — ü' } }))
      .toBe('{"a":{"c":"http://x/y — ü","d":[3,{"y":2,"z":1}]},"b":1}');
  });

  it('adds client_id, timestamp and the checksum over both', () => {
    const p = withChecksum({ amount: 21000 }, 'kidili', 1794563372);
    expect(p).toEqual({ amount: 21000, client_id: 'kidili', timestamp: 1794563372, checksum: checksum({ amount: 21000, client_id: 'kidili', timestamp: 1794563372 }) });
    expect(p.checksum).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('a packet made by the ordering platform’s PHP', () => {
  const fixture = JSON.parse(readFileSync(join(FIXTURES, 'php-callback.json'), 'utf8')) as {
    packet: Record<string, string>; signature: string; checksum: string;
  };

  it('opens, and its signature and checksum agree with ours', () => {
    const { data } = openPacket(fixture.packet, keys);
    expect((data.Data as Record<string, unknown>).requestRefNo).toBe('KDL-2051');
    expect(signature(String(data.client_id), Number(data.timestamp), fixture.packet.payload, SECRET)).toBe(fixture.signature);
    const { checksum: sent, ...rest } = data;
    expect(sent).toBe(fixture.checksum);
    expect(checksum(rest)).toBe(fixture.checksum);
  });

  it('reads as a success for KDL-2051 of TSh 21,000 to merchant 55667788', () => {
    const f = readCallback(openPacket(fixture.packet, keys).data);
    expect(f).toMatchObject({
      reference: 'PHP-REF-0001', billReference: 'KDL-2051', outcome: 'SUCCESS', amountTzs: 21000, merchantCode: '55667788',
      transactionRef: 'TX-9001', clientId: 'gateway-callback-client', timestamp: 1794563372,
    });
  });

  it('is refused when changed, or opened with another key', () => {
    const bytes = Buffer.from(fixture.packet.payload, 'base64');
    bytes[5] ^= 1;
    expect(() => openPacket({ ...fixture.packet, payload: bytes.toString('base64') }, keys)).toThrow('hmac mismatch');
    expect(() => openPacket(fixture.packet, new Map([['other', gatewayPrivate]]))).toThrow('key unwrap failed');
    expect(() => openPacket({ ...fixture.packet, iv: 'not base64!' }, keys)).toThrow(PacketError);
    expect(() => openPacket({ key: 'a' }, keys)).toThrow('missing payload');
  });
});

describe('a packet made by Kidili', () => {
  it('round-trips through openPacket', () => {
    const payload = withChecksum({ requestBillNo: 'KDL-7', amount: 5000 }, 'kidili', 1794563372);
    const packet = sealPacket(payload, callbackPublic, 'kidili-callback-test');
    expect(openPacket(packet, keys).data).toEqual(payload);
  });

  it.skipIf(!process.env.ORDERING_BACKEND_DIR)('opens with the ordering platform’s PHP decryptPacket', () => {
    const payload = withChecksum({ jamiiSrvBillRef: 'KDL-2051', callback_url: 'https://x/y', note: 'asante — ü', amount: 21000 }, 'kidili', 1794563372);
    const packet = sealPacket(payload, callbackPublic, 'kidili-callback-test');
    const out = execFileSync('php', [join(FIXTURES, '..', '..', '..', 'scripts', 'payments', 'php-envelope.php'), process.env.ORDERING_BACKEND_DIR!,
      'open', join(FIXTURES, 'callback-test-private.pem'), SECRET], {
      input: JSON.stringify({ packet, signature: signature('kidili', 1794563372, packet.payload, SECRET) }),
    }).toString();
    expect(JSON.parse(out)).toMatchObject({ signatureOk: true, checksumOk: true, payload: { jamiiSrvBillRef: 'KDL-2051', amount: 21000 } });
  });
});

describe('safeEqual', () => {
  it('compares in constant time and treats different lengths as unequal', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});

describe('reading a callback', () => {
  it('reads the flat snake_case shape', () => {
    expect(readCallback({
      status: 'SUCCESS', payment_ref_no: 'R1', request_ref_no: 'KDL-9', amount: '21000.00', merchant_code: 'M1', transaction_id: 'T1',
      timestamp: '1794563372', client_id: 'c',
    })).toMatchObject({ reference: 'R1', billReference: 'KDL-9', outcome: 'SUCCESS', amountTzs: 21000, merchantCode: 'M1', timestamp: 1794563372 });
  });

  it('reads what the ordering platform also accepts: result_status, boq_ref_no, result_desc, salesRefNo, data', () => {
    expect(readCallback({ callback_ref_no: 'CB-1', result_status: 'FAILED', boq_ref_no: 'KDL-9', result_desc: 'No balance', result_code: '0' }))
      .toMatchObject({ reference: 'CB-1', outcome: 'FAILED', billReference: 'KDL-9', resultMessage: 'No balance' });
    expect(readCallback({ result_status: 'SUCCESS', data: { salesRefNo: 'S1', requestRefNo: 'KDL-9', amount: 5000 } }))
      .toMatchObject({ reference: 'S1', outcome: 'SUCCESS', billReference: 'KDL-9', amountTzs: 5000 });
  });

  it('decides the outcome: words first, then Error, then the result code', () => {
    const o = (b: Record<string, unknown>) => readCallback(b).outcome;
    for (const w of ['SUCCESS', 'successful', 'COMPLETED', 'PAID']) expect(o({ status: w })).toBe('SUCCESS');
    for (const w of ['FAILED', 'FAILURE', 'cancelled', 'REJECTED', 'EXPIRED']) expect(o({ status: w })).toBe('FAILED');
    expect(o({ status: 'PENDING' })).toBe('PENDING');
    expect(o({ Status: 0, Error: true, Data: { resultCode: 0 } })).toBe('FAILED');
    expect(o({ Status: 0, Error: false, Data: { resultCode: '0' } })).toBe('SUCCESS');
    expect(o({ Status: 0, Error: false, Data: { resultCode: 17 } })).toBe('FAILED');
    expect(o({ result_code: '0' })).toBe('SUCCESS');
    expect(o({})).toBe('PENDING');
  });

  it('refuses amounts that are not whole shillings', () => {
    for (const a of ['21000.5', '-1', 'abc', 1e15, 21000.25]) expect(readCallback({ amount: a }).amountTzs).toBeNull();
    expect(readCallback({ amount: 21000 }).amountTzs).toBe(21000);
  });

  it('accepts the three spellings of the payment reference', () => {
    for (const k of ['paymentRefNno', 'paymentRefNo', 'payment_ref_no']) expect(readCallback({ Data: { [k]: 'X' } }).reference).toBe('X');
  });
});

describe('normaliseMsisdn', () => {
  it('makes 255XXXXXXXXX of the usual ways to write a number', () => {
    for (const n of ['0754 123 456', '+255754123456', '255754123456', '754123456', '(0754)-123-456']) expect(normaliseMsisdn(n)).toBe('255754123456');
    for (const n of ['0854123456', '12345', '07541234567', 'abc']) expect(normaliseMsisdn(n)).toBeNull();
  });
});
