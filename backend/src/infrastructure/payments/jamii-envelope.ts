// The Jamii billing gateway's signed, encrypted packet (integration §3), in node:crypto. The same
// code serves both directions; only whose RSA key wraps the AES key changes:
//   outbound (Kidili → gateway: G1, G2, G3) the gateway's public key; we sign with our client secret;
//   inbound  (gateway → Kidili: G6 callback) our callback public key; the gateway signs with the
//            callback secret, and we open it with our callback private key.
// Packet: { kid, key: b64 RSA-OAEP-SHA256(aesKey), payload: b64 AES-256-CBC(json), iv: b64, hmac: b64
// HMAC-SHA256(aesKey, iv ‖ ciphertext) }. Tested both ways against the ordering platform's PHP
// (PayloadCryptoService): test/fixtures/jamii and jamii-envelope.spec.ts.
import {
  constants, createCipheriv, createDecipheriv, createHash, createHmac, type KeyObject, privateDecrypt, publicEncrypt, randomBytes,
  timingSafeEqual,
} from 'node:crypto';

export interface Packet {
  kid: string;
  key: string;
  payload: string;
  iv: string;
  hmac: string;
}

/** Why a packet could not be opened. Never says which step, to the sender (integration §4.6). */
export class PacketError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = 'PacketError';
  }
}

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/**
 * The gateway's canonical JSON: object keys sorted recursively (arrays keep their order), no
 * spaces, slashes and non-ASCII characters not escaped — JSON.stringify escapes neither, as PHP's
 * json_encode(JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) does.
 */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value as Json));
}

function sortKeys(value: Json): Json {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value === null || typeof value !== 'object') return value;
  // PHP's ksort compares keys with the standard comparison; our keys are ASCII names, for which a
  // plain code-unit sort is the same order.
  return Object.fromEntries(Object.keys(value).sort().map((k) => [k, sortKeys(value[k])]));
}

/** Lower-case hex SHA-256 of the canonical JSON (the `checksum` field). */
export function checksum(payload: Record<string, unknown>): string {
  return createHash('sha256').update(canonicalJson(payload), 'utf8').digest('hex');
}

/** The `signature` header: hex HMAC-SHA256(secret, "clientId|timestamp|payload"), payload = the b64 ciphertext as sent. */
export function signature(clientId: string, timestamp: string | number, payload: string, secret: string): string {
  return createHmac('sha256', secret).update(`${clientId}|${timestamp}|${payload}`, 'utf8').digest('hex');
}

/** Constant-time comparison of two strings (equal lengths only; different lengths are simply unequal). */
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a, 'utf8');
  const y = Buffer.from(b, 'utf8');
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Encrypts a payload (which already carries client_id, timestamp and checksum) to the recipient's public key. */
export function sealPacket(payload: Record<string, unknown>, recipientPublicKey: KeyObject, kid: string): Packet {
  const aesKey = randomBytes(32);
  const iv = randomBytes(16);
  const cipher = createCipheriv('aes-256-cbc', aesKey, iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  const wrapped = publicEncrypt({ key: recipientPublicKey, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, aesKey);
  return {
    kid,
    key: wrapped.toString('base64'),
    payload: ciphertext.toString('base64'),
    iv: iv.toString('base64'),
    hmac: createHmac('sha256', aesKey).update(Buffer.concat([iv, ciphertext])).digest('base64'),
  };
}

/**
 * Opens a packet with our private key: unwrap the AES key, check the HMAC in constant time (before
 * decrypting: encrypt-then-MAC), decrypt, parse. `keys` maps kid → private key; a packet without a
 * kid, or with one we do not know, is tried against each key (rotation, SP-10). Throws PacketError.
 * The envelope proves secrecy and integrity, not who sent it: check the signature afterwards.
 */
export function openPacket(body: unknown, keys: ReadonlyMap<string, KeyObject>): { packet: Packet; data: Record<string, unknown> } {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new PacketError('not an object');
  const b = body as Record<string, unknown>;
  for (const field of ['key', 'payload', 'iv', 'hmac'] as const) {
    if (typeof b[field] !== 'string' || b[field] === '') throw new PacketError(`missing ${field}`);
  }
  const packet: Packet = { kid: typeof b.kid === 'string' ? b.kid : '', key: b.key as string, payload: b.payload as string, iv: b.iv as string, hmac: b.hmac as string };
  const iv = base64(packet.iv, 'iv');
  const ciphertext = base64(packet.payload, 'payload');
  const mac = base64(packet.hmac, 'hmac');
  const wrapped = base64(packet.key, 'key');
  if (iv.length !== 16) throw new PacketError('iv is not 16 bytes');

  const candidates = keys.has(packet.kid) ? [keys.get(packet.kid)!] : [...keys.values()];
  let aesKey: Buffer | null = null;
  for (const key of candidates) {
    try {
      aesKey = privateDecrypt({ key, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, wrapped);
      break;
    } catch {
      // the next key, if any
    }
  }
  if (!aesKey || aesKey.length !== 32) throw new PacketError('key unwrap failed');

  const expected = createHmac('sha256', aesKey).update(Buffer.concat([iv, ciphertext])).digest();
  if (expected.length !== mac.length || !timingSafeEqual(expected, mac)) throw new PacketError('hmac mismatch');

  let plaintext: string;
  try {
    const decipher = createDecipheriv('aes-256-cbc', aesKey, iv);
    plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    throw new PacketError('decryption failed');
  }
  let data: unknown;
  try {
    data = JSON.parse(plaintext);
  } catch {
    throw new PacketError('not JSON');
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) throw new PacketError('not a JSON object');
  return { packet, data: data as Record<string, unknown> };
}

/** Strict base64: what Buffer.from would silently skip is refused, as PHP's base64_decode(…, true) does. */
function base64(value: string, field: string): Buffer {
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(value) || value.length % 4 !== 0) throw new PacketError(`${field} is not base64`);
  return Buffer.from(value, 'base64');
}

/** Adds client_id, timestamp and checksum (integration §3.1 steps 2–4), in that order. */
export function withChecksum(business: Record<string, unknown>, clientId: string, timestamp: number): Record<string, unknown> {
  const payload: Record<string, unknown> = { ...business, client_id: clientId, timestamp };
  return { ...payload, checksum: checksum(payload) };
}
