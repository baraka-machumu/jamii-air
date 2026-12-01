// Shared e2e setup: the real HTTP pipeline (configureApp) on the local database.
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';

if (existsSync('.env')) process.loadEnvFile('.env');
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = process.env.E2E_LOG_LEVEL ?? 'silent'; // E2E_LOG_LEVEL=info: read the API's log (the SP-11 check)
process.env.REQUIRE_INVITE = 'false';
// The admin tests sign in with 2FA, whatever the local .env says (it may switch it off, I.9).
process.env.ADMIN_TOTP_REQUIRED = 'true';
process.env.ADMIN_SET_PASSWORDS = 'true'; // as on UAT (I.11)

// ── A stand-in for the Lipa merchant login (Kidili K6a.2), shaped like the real answer ──
// Any Lipa code signs in with LIPA_PASSPHRASE; the owner's NIDA number is 19980623 + the code,
// zero-padded. A code starting 99 answers 502 (Lipa unavailable); one starting 88 signs in with no
// name, NIDA number or city, and cash-out by T-PESA. Codes are random, so reruns never collide.
export const LIPA_PASSPHRASE = 'lipa-test-pass';

let lipaStub: Promise<string> | undefined;

function startLipaStub(): Promise<string> {
  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk: Buffer) => { raw += chunk.toString(); });
    req.on('end', () => {
      const { LipaCode: code = '', Passphrase: pass } = JSON.parse(raw || '{}') as { LipaCode?: string; Passphrase?: string };
      if (code.startsWith('99')) { res.writeHead(502, { 'Content-Type': 'text/html' }).end('<html>Bad Gateway</html>'); return; }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (pass !== LIPA_PASSPHRASE) { res.end(JSON.stringify({ Message: 'Invalid credentials', Status: 1, Data: null, Error: true })); return; }
      const bare = code.startsWith('88');
      res.end(JSON.stringify({
        Message: 'Login successful', Status: 0, Error: false,
        Data: {
          id: 6, first_name: bare ? null : 'THERESIA', middle_name: bare ? null : 'JOHN', last_name: bare ? null : 'NGASSA', email: null,
          phone_number: '255738045347', otp_fsp_id: '505', jamii_no: bare ? null : `19980623${code.padStart(12, '0')}`,
          contact_person: 'THERESIA JOHN NGASSA', cash_out_fsp_name: bare ? 'T-PESA' : 'M-PESA', cash_out_client_name: 'THERESIA NGASSA',
          cash_out_fsp_type: 'MNOs', address: '--', has_device: false, cashout_client_no: '255754000111', wallet_fsp_id: '505',
          business_city: bare ? null : 'Dodoma', lipa_display_name: 'TJ NAFAKA', tin: '151017291', token: 'not-a-real-token',
        },
      }));
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      server.unref();
      resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}/lipa/login`);
    });
  });
}

/** A fresh 8-digit Lipa code: an ordinary account, or (prefix '88' / '99') a bare one or Lipa down. */
export function lipaCode(prefix = ''): string {
  const n = String(randomBytes(4).readUInt32BE() % 1_000_000).padStart(6, '0');
  return prefix ? `${prefix}${n}` : String(10_000_000 + (randomBytes(4).readUInt32BE() % 70_000_000));
}

export async function createApp(): Promise<INestApplication<App>> {
  process.env.LIPA_MERCHANT_SHOP_AUTH = await (lipaStub ??= startLipaStub());
  const { AppModule } = await import('../src/app.module.js');
  const { configureApp } = await import('../src/app.setup.js');
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>({ bodyParser: false });
  configureApp(app);
  await app.init();
  return app;
}

export interface TestUser {
  id: string;
  username: string;
  email: string;
  password: string;
  accessToken: string;
  refreshToken: string;
}

export async function registerUser(app: INestApplication<App>, prefix = 'e2e'): Promise<TestUser> {
  const username = `${prefix}_${randomBytes(4).toString('hex')}`;
  const body = { username, email: `${username}@example.test`, password: 'mango-chai-2026', dateOfBirth: '1995-03-01', acceptTerms: true };
  const res = await request(app.getHttpServer()).post('/api/v1/auth/register').send(body).expect(201);
  return { id: res.body.user.id, username, email: body.email, password: body.password, accessToken: res.body.accessToken, refreshToken: res.body.refreshToken };
}

/** supertest agent with the user's bearer token. */
export function as(app: INestApplication<App>, user: TestUser) {
  const server = app.getHttpServer();
  const auth = (r: request.Test) => r.set('Authorization', `Bearer ${user.accessToken}`);
  return {
    get: (url: string) => auth(request(server).get(url)),
    put: (url: string) => auth(request(server).put(url)),
    patch: (url: string) => auth(request(server).patch(url)),
    post: (url: string) => auth(request(server).post(url)),
    delete: (url: string) => auth(request(server).delete(url)),
  };
}

/** Apply to sell, step one: sign in to a Lipa merchant account (the stand-in); the merchant token. */
export async function merchantToken(app: INestApplication<App>, user: TestUser, code = lipaCode()): Promise<string> {
  const res = await as(app, user).post('/api/v1/sellers/merchant-check').send({ lipaCode: code, passphrase: LIPA_PASSPHRASE }).expect(200);
  return res.body.merchantToken as string;
}

/** A real JPEG (1200 × 900) uploaded with a presigned PUT; returns its mediaId. */
export async function uploadPhoto(app: INestApplication<App>, user: TestUser, purpose: 'POST' | 'AVATAR' | 'STORY' | 'MESSAGE' | 'ROOM_POST' | 'SELLER_ID' | 'PRODUCT' = 'POST'): Promise<string> {
  const sharp = (await import('sharp')).default;
  const bytes = await sharp({ create: { width: 1200, height: 900, channels: 3, background: '#c73' } }).jpeg().toBuffer();
  const intent = (await as(app, user).post('/api/v1/media/uploads')
    .send({ kind: 'IMAGE', purpose, mimeType: 'image/jpeg', byteSize: bytes.length }).expect(201)).body;
  const put = await fetch(intent.uploadUrl, { method: 'PUT', headers: intent.headers, body: new Uint8Array(bytes) });
  if (put.status !== 200) throw new Error(`upload PUT failed: ${put.status}`);
  return intent.mediaId as string;
}

/** The media worker's processor, called directly (no queue timing). */
export async function mediaProcessor(app: INestApplication<App>) {
  const { MediaProcessor } = await import('../src/workers/media/media.processor.js');
  const { PrismaService } = await import('../src/infrastructure/prisma/prisma.service.js');
  const { StorageService } = await import('../src/infrastructure/storage/storage.service.js');
  const { MediaProcedures } = await import('../src/infrastructure/db-procedures/media.procedures.js');
  const { NotificationJobs } = await import('../src/infrastructure/queue/queue.module.js');
  return new MediaProcessor(app.get(PrismaService), app.get(StorageService), app.get(MediaProcedures), app.get(NotificationJobs));
}

/** Create a post and run its media through the worker: returns the PUBLISHED post's id. */
export async function publishPost(app: INestApplication<App>, user: TestUser, caption?: string): Promise<string> {
  const mediaId = await uploadPhoto(app, user);
  const post = (await as(app, user).post('/api/v1/posts').send({ mediaIds: [mediaId], caption }).expect(201)).body;
  const result = await (await mediaProcessor(app)).process(mediaId);
  if (result !== 'READY') throw new Error(`media processing: ${result}`);
  return post.id as string;
}

/**
 * A PUBLISHED video post (BR-CT-07) without ffmpeg: the upload is placeholder bytes (the API only
 * checks the object exists), and processing is completed the way the worker reports it, with
 * the variants a real transcode makes. Transcoding itself is covered by the worker's own tests.
 */
export async function publishVideo(app: INestApplication<App>, user: TestUser, caption?: string): Promise<string> {
  const bytes = randomBytes(1024);
  const intent = (await as(app, user).post('/api/v1/media/uploads')
    .send({ kind: 'VIDEO', purpose: 'POST', mimeType: 'video/mp4', byteSize: bytes.length }).expect(201)).body;
  const put = await fetch(intent.uploadUrl, { method: 'PUT', headers: intent.headers, body: new Uint8Array(bytes) });
  if (put.status !== 200) throw new Error(`upload PUT failed: ${put.status}`);
  const mediaId = intent.mediaId as string;
  const post = (await as(app, user).post('/api/v1/posts').send({ mediaIds: [mediaId], caption }).expect(201)).body;

  const { MediaProcedures } = await import('../src/infrastructure/db-procedures/media.procedures.js');
  const key = (name: string) => `users/${user.id}/media/${mediaId}/${name}`;
  await app.get(MediaProcedures).complete(mediaId, 720, 1280, 'LEHV6nWB2yk8pyo0adR*.7kCMdnj', [
    { variant: 'VIDEO_720', objectKey: key('video_720.mp4'), width: 720, height: 1280, mimeType: 'video/mp4', byteSize: 900000 },
    { variant: 'POSTER', objectKey: key('poster.webp'), width: 720, height: 1280, mimeType: 'image/webp', byteSize: 20000 },
    { variant: 'THUMB', objectKey: key('thumb.webp'), width: 320, height: 320, mimeType: 'image/webp', byteSize: 8000 },
  ], 12000);
  return post.id as string;
}

export async function block(app: INestApplication<App>, blocker: TestUser, target: TestUser): Promise<void> {
  await as(app, blocker).put(`/api/v1/users/${target.id}/block`).expect(200);
}

type Schema = { $ref?: string; type?: string; properties?: Record<string, Schema>; required?: string[]; items?: Schema; allOf?: Schema[]; nullable?: boolean };
type OpenApi = { paths: Record<string, Record<string, unknown>>; components: { schemas: Record<string, Schema> } };

/** The OpenAPI document of this app, exactly as `npm run openapi` builds it (Plan task 2.14). */
export async function openApiDocument(app: INestApplication<App>): Promise<OpenApi> {
  const { buildOpenApiDocument } = await import('../src/app.setup.js');
  return buildOpenApiDocument(app) as unknown as OpenApi;
}

/**
 * Asserts a response body matches a component schema by field names: no field the spec does not
 * declare, and every required field present (recursively through objects and arrays).
 */
export function expectConforms(doc: OpenApi, schemaName: string, body: unknown, path = schemaName): void {
  if (!doc.components.schemas[schemaName]) throw new Error(`no schema named ${schemaName}`);
  const resolve = (s: Schema): Schema => (s.$ref ? doc.components.schemas[s.$ref.split('/').pop()!] : s.allOf ? resolve(s.allOf[0]) : s);
  const check = (schema: Schema, value: unknown, at: string): void => {
    const s = resolve(schema);
    if (value === null || value === undefined) return;
    if (s.type === 'array') {
      if (!Array.isArray(value)) throw new Error(`${at}: the spec says array, the response is ${typeof value}`);
      return value.forEach((v, i) => check(s.items!, v, `${at}[${i}]`));
    }
    if (Array.isArray(value)) throw new Error(`${at}: the response is an array, the spec says ${s.type ?? 'object'}`);
    if (!s.properties || typeof value !== 'object') return;
    const declared = Object.keys(s.properties);
    const extra = Object.keys(value).filter((k) => !declared.includes(k));
    if (extra.length) throw new Error(`${at}: undocumented field(s) ${extra.join(', ')}`);
    const missing = (s.required ?? []).filter((k) => !(k in (value as object)));
    if (missing.length) throw new Error(`${at}: missing required field(s) ${missing.join(', ')}`);
    for (const [k, v] of Object.entries(value)) check(s.properties[k], v, `${at}.${k}`);
  };
  check({ $ref: `#/components/schemas/${schemaName}` }, body, path);
}

/**
 * Runs an UPDATE as the superuser with triggers off, to back-date rows (updated_at is otherwise
 * reset by its trigger). Arranging state only; the API under test never does this.
 */
export async function backdate(sql: string, params: unknown[] = []): Promise<void> {
  const pg = (await import('pg')).default;
  const env = process.env;
  const client = new pg.Client({
    connectionString: `postgresql://postgres:${env.POSTGRES_SUPERUSER_PASSWORD}@localhost:${env.POSTGRES_PORT ?? 5432}/${env.POSTGRES_DB ?? 'jamii_air'}`,
  });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL session_replication_role = replica');
    await client.query(sql, params);
    await client.query('COMMIT');
  } finally {
    await client.end();
  }
}

/**
 * A signed-in admin of the given role: arranged in the database (owner role, as no API creates
 * the first admin), then through the real sign-in with TOTP enrolment. Returns the access token.
 */
export async function adminSession(app: INestApplication<App>, role: 'SUPER_ADMIN' | 'MODERATOR'): Promise<{ id: string; accessToken: string }> {
  const pg = (await import('pg')).default;
  const argon2 = (await import('argon2')).default;
  const { totpAt, totpStep } = await import('../src/infrastructure/crypto/totp.js');
  const email = `admin_${randomBytes(4).toString('hex')}@jamii.test`;
  const password = 'admin-pass-mango-2026';
  const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await owner.connect();
  const hash = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 });
  const { rows } = await owner.query<{ id: string }>(
    `INSERT INTO admin_users (email, display_name, password_hash, role) VALUES ($1, 'Test Admin', $2, $3) RETURNING id`, [email, hash, role]);
  await owner.end();

  const server = app.getHttpServer();
  const step = (await request(server).post('/api/v1/admin/auth/login').send({ email, password }).expect(200)).body;
  const code = totpAt(step.enrollment.secret, totpStep());
  const session = (await request(server).post('/api/v1/admin/auth/totp/enroll').send({ challengeToken: step.challengeToken, code }).expect(200)).body;
  return { id: rows[0].id, accessToken: session.accessToken };
}

// ── Shops (Kidili K6) ──

/** A user approved as a seller through the real application and the portal, with a Lipa code. */
export async function approvedSeller(app: INestApplication<App>, admin: { accessToken: string }, settings: { deliveryFeeTzs?: number; offersPickup?: boolean } = {}): Promise<TestUser> {
  const me = await registerUser(app, 'shop');
  const idMediaId = await uploadPhoto(app, me, 'SELLER_ID');
  const token = await merchantToken(app, me);
  const sent = (await as(app, me).post('/api/v1/sellers/applications').send({
    merchantToken: token, shopName: `Duka ${me.username.slice(-6)}`, category: 'FASHION', region: 'Arusha', payoutNetwork: 'MPESA',
    payoutMsisdn: '+255712345678', legalName: 'Neema Mollel', nidaNumber: '19900101123450001234', idMediaId, rulesAccepted: true,
  }).expect(201)).body;
  await request(app.getHttpServer()).post(`/api/v1/admin/seller-applications/${sent.application.id}/approve`)
    .set('Authorization', `Bearer ${admin.accessToken}`).send({ note: 'ID checked' }).expect(200);
  if (Object.keys(settings).length) await as(app, me).patch('/api/v1/me/seller').send(settings).expect(200);
  return me;
}

/** A product on sale, its photo processed; returns the product and its options' ids, in order. */
export async function listProduct(app: INestApplication<App>, seller: TestUser,
  p: { priceTzs: number; options: { label: string; stock: number }[]; pickupAllowed?: boolean; name?: string }): Promise<{ id: string; optionIds: string[] }> {
  const photo = await uploadPhoto(app, seller, 'PRODUCT');
  const made = (await as(app, seller).post('/api/v1/products').send({
    name: p.name ?? 'Kitenge dress', category: 'FASHION', priceTzs: p.priceTzs, pickupAllowed: p.pickupAllowed ?? false, mediaIds: [photo], options: p.options,
  }).expect(201)).body;
  if ((await (await mediaProcessor(app)).process(photo)) !== 'READY') throw new Error('product photo not processed');
  return { id: made.id as string, optionIds: (made.options as { id: string }[]).map((o) => o.id) };
}

/** Polls until `check` returns something truthy (or the time runs out). */
export async function waitFor<T>(check: () => Promise<T | null | undefined | false>, timeoutMs = 10_000, everyMs = 100): Promise<T> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const v = await check();
    if (v) return v;
    if (Date.now() > until) throw new Error('waitFor: timed out');
    await new Promise((r) => setTimeout(r, everyMs));
  }
}

/**
 * A fresh Tanzanian mobile number (07…), so the per-number push limit is fresh each run. `last` 0-3
 * makes the fake provider's test number for that outcome (…0000 refused, …0001 fails, …0002 no
 * answer, …0003 wrong amount); anything else is an ordinary number, which the fake pays.
 */
export function phone(last: number | string = 6): string {
  const outcome = /^[0-3]$/.test(String(last));
  const digits = outcome ? 4 : 7;
  return `07${String(randomBytes(4).readUInt32BE() % 10 ** digits).padStart(digits, '0')}${outcome ? '000' : ''}${last}`;
}
