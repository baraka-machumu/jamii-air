// Typed, validated configuration (Plan task 2.2, TRD SE-06). Read once at boot from the
// environment; the app refuses to start on a missing or invalid value.
//
// SR-02: the API and worker connect with DATABASE_URL as the runtime role (jamii_app). The owner
// role (MIGRATION_DATABASE_URL) is for `prisma migrate deploy` only and is never read here; a
// DATABASE_URL that logs in as the owner or a superuser is rejected.
import { createPrivateKey, createPublicKey, type KeyObject } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isIP } from 'node:net';

export const NODE_ENVS = ['development', 'test', 'uat', 'production'] as const;
export type NodeEnv = (typeof NODE_ENVS)[number];

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
type LogLevel = (typeof LOG_LEVELS)[number];

/** Database roles the runtime must never use (SR-02). */
const FORBIDDEN_DB_USERS = ['jamii_owner', 'postgres'];

export class AppConfig {
  readonly nodeEnv: NodeEnv;
  readonly port: number;
  readonly databaseUrl: string;
  readonly logLevel: LogLevel;
  /** Pilot gate (BR-AC-02): registration needs an invite code. */
  readonly requireInvite: boolean;
  /** HS256 key for user access tokens (AU-02). */
  readonly jwtAccessSecret: string;
  /** HMAC key for password-reset codes (stored as HMAC, never plaintext: SR-05). */
  readonly authCodeSecret: string;
  /**
   * Transactional email. Local development points at Mailpit, which wants no credentials; a real
   * provider (Resend, Plan 5.0) is the same SMTP path with a user and password, so there is one
   * code path rather than a provider SDK.
   */
  readonly smtp: { host: string; port: number; from: string; user: string | null; password: string | null; secure: boolean };
  /** Public base for media variant URLs (API-10): the nginx media cache, or MinIO locally. No trailing slash. */
  readonly mediaBaseUrl: string;
  /** BullMQ queues, rate-limit counters (TRD §12 Redis). */
  readonly redisUrl: string;
  readonly s3: S3Config;
  /** Share links and app links (TRD SH-01/02). */
  readonly links: LinksConfig;
  /** Expo Push API (TRD NT-03). */
  readonly push: PushConfig;
  /** Admin portal (TRD §8). */
  readonly admin: AdminConfig;
  /** The Lipa merchant system Apply to sell signs in to (Kidili K6a.2). */
  readonly lipa: LipaConfig;
  /** Shops payments through the Jamii billing gateway (Kidili K6, integration §6). */
  readonly payments: PaymentsConfig;
  /** Oldest mobile app version the API serves (API-07); null = no gate. */
  readonly minAppVersion: string | null;
  /**
   * Which proxies' X-Forwarded-For to believe (Express `trust proxy`), so per-IP rate limits key on
   * the client, not on nginx (Plan 5.4). `false`: trust none, the client is whoever connected. A
   * hop count, or a list of addresses / CIDRs / `loopback`, `linklocal`, `uniquelocal`. Never "all":
   * a client could then claim any IP and step around every limit.
   */
  readonly trustProxy: false | number | string[];

  constructor(values: Omit<AppConfig, 'isProduction' | 'swaggerEnabled'>) {
    this.nodeEnv = values.nodeEnv;
    this.port = values.port;
    this.databaseUrl = values.databaseUrl;
    this.logLevel = values.logLevel;
    this.requireInvite = values.requireInvite;
    this.jwtAccessSecret = values.jwtAccessSecret;
    this.authCodeSecret = values.authCodeSecret;
    this.smtp = values.smtp;
    this.mediaBaseUrl = values.mediaBaseUrl;
    this.redisUrl = values.redisUrl;
    this.s3 = values.s3;
    this.links = values.links;
    this.push = values.push;
    this.admin = values.admin;
    this.lipa = values.lipa;
    this.payments = values.payments;
    this.minAppVersion = values.minAppVersion;
    this.trustProxy = values.trustProxy;
  }

  get isProduction(): boolean {
    return this.nodeEnv === 'production';
  }

  /** OpenAPI docs are served everywhere except production (Plan task 2.3). */
  get swaggerEnabled(): boolean {
    return !this.isProduction;
  }
}

export interface S3Config {
  /** Where the API and worker reach the object store. */
  endpoint: string;
  /** Host put into presigned upload URLs: must be reachable from phones (default: endpoint). */
  publicEndpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export interface LinksConfig {
  /** Public site that serves /p/:id, /u/:username and /.well-known (shareUrl base). No trailing slash. */
  webBaseUrl: string;
  /** Android App Links (assetlinks.json); unset until the app identifiers exist (Plan 0.3). */
  androidPackage: string | null;
  /** SHA-256 fingerprints of the app signing certificates (EAS / Play), AA:BB:… form. */
  androidCertSha256: string[];
  /** iOS Universal Links (apple-app-site-association): `<TeamID>.<bundleId>`. */
  iosAppId: string | null;
  /** App Store page, shown on the landing page once the app is listed. */
  iosStoreUrl: string | null;
}

export interface PushConfig {
  /** Base of the Expo Push API (…/send, …/getReceipts). No trailing slash. */
  apiUrl: string;
  /** Expo access token, required once "enhanced push security" is on for the project. */
  accessToken: string | null;
}

export interface AdminConfig {
  /** HS256 key for admin access and login-challenge tokens; separate from the app's (AU-02). */
  jwtSecret: string;
  /** Encrypts TOTP secrets at rest (AES-256-GCM, key = SHA-256 of this). */
  totpKey: string;
  /** The admin portal's origin: the only one CORS allows, and only on /api/v1/admin. */
  origin: string;
  /**
   * ADMIN_TOTP_REQUIRED (default true). False lets an admin who has already set up an
   * authenticator in with email and password alone - a temporary switch for local and UAT, asked
   * for by the owner (2026-11-20). Refused in production: there the portal always asks for the code.
   */
  totpRequired: boolean;
  /**
   * ADMIN_SET_PASSWORDS (default false). True lets a super-admin type a new password for an app user
   * or another admin - for local and UAT, where no reset email reaches the testers (owner,
   * 2026-12-01). Refused in production: there nobody but the person sets their password.
   */
  setPasswords: boolean;
}

export interface LipaConfig {
  /**
   * The Lipa merchant login (POST `{ LipaCode, Passphrase }`), e.g. http://10.26.203.99:8444/lipa/login.
   * Null: Apply to sell answers 503 MERCHANT_UNAVAILABLE at its first step.
   */
  merchantAuthUrl: string | null;
}

export const PAYMENT_CHANNELS = ['MPESA', 'MIXX', 'AIRTEL', 'HALOPESA', 'AZAMPESA', 'TPESA', 'JAMII_WALLET', 'CARD', 'QR'] as const;
export type PaymentChannelCode = (typeof PAYMENT_CHANNELS)[number];

export interface PaymentsConfig {
  /**
   * PAYMENTS_PROVIDER: `fake` (local, tests, and UAT until Kidili's own gateway credentials arrive),
   * `jamii`, or `off` (no payments: checkout answers 503; the default in production until the gateway
   * is set up there). The fake is refused in production (security doc SP-01).
   */
  provider: 'fake' | 'jamii' | 'off';
  /** PAYMENT_CHANNELS: what GET /payments/channels offers (integration §5); CARD only with the card settings. */
  channels: PaymentChannelCode[];
  /** PAYMENT_RETURN_BASE_URL: the page the card network sends the buyer back to (design §5.3). */
  returnBaseUrl: string;
  /**
   * JAMII_STATUS_QUERY_ALL_CHANNELS (Q-G4): ask G5 about push and QR payments too, not only card.
   * False until the gateway team confirms G5 answers for a bill paid any way.
   */
  statusQueryAllChannels: boolean;
  /** FAKE_PAYMENT_DELAY_MS: how long the fake waits before it "calls back" (default 3000). */
  fakeDelayMs: number;
  /** Set when the provider is `jamii`. */
  jamii: JamiiConfig | null;
}

export interface JamiiConfig {
  /** G1, G3. */
  baseUrl: string;
  /** G2 (the same host today, configured apart as the ordering platform does). */
  pushBaseUrl: string;
  /** Kidili's own outbound credentials (never the ordering platform's). */
  clientId: string;
  clientSecret: string;
  kid: string;
  /** The gateway's public key: wraps the AES key of what we send. */
  gatewayPublicKey: KeyObject;
  channelId: string;
  extSystemCode: string;
  requestedByCode: string;
  fspCode: string;
  /** G6: where the gateway calls back. */
  callbackUrl: string;
  callbackClientId: string;
  callbackClientSecret: string;
  /** kid → our callback private key; two during a rotation (SP-10). */
  callbackKeys: Map<string, KeyObject>;
  /** Source addresses allowed to call back (SP-03); required. */
  callbackAllowedIps: string[];
  replayWindowS: number;
  /** G4, G5 (KIMTANDAO selfcare). Null: no card payments (Q-G6). */
  card: { baseUrl: string; merchantCode: string; apiKey: string } | null;
}

export class ConfigError extends Error {
  constructor(readonly problems: string[]) {
    super(`Invalid configuration:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'ConfigError';
  }
}

/** Builds the config from environment variables, collecting every problem before failing. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const problems: string[] = [];

  const nodeEnv = (env.NODE_ENV ?? 'development') as NodeEnv;
  if (!NODE_ENVS.includes(nodeEnv)) problems.push(`NODE_ENV must be one of ${NODE_ENVS.join(', ')}`);

  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) problems.push('PORT must be an integer 1–65535');

  const logLevel = (env.LOG_LEVEL ?? (nodeEnv === 'production' ? 'info' : 'debug')) as LogLevel;
  if (!LOG_LEVELS.includes(logLevel)) problems.push(`LOG_LEVEL must be one of ${LOG_LEVELS.join(', ')}`);

  const databaseUrl = env.DATABASE_URL ?? '';
  problems.push(...checkDatabaseUrl(databaseUrl, env.MIGRATION_DATABASE_URL));

  const requireInvite = parseBoolean(env.REQUIRE_INVITE ?? 'true');
  if (requireInvite === undefined) problems.push('REQUIRE_INVITE must be true or false');

  const jwtAccessSecret = env.JWT_ACCESS_SECRET ?? '';
  if (jwtAccessSecret.length < 32) problems.push('JWT_ACCESS_SECRET must be at least 32 characters');
  const authCodeSecret = env.AUTH_CODE_SECRET ?? '';
  if (authCodeSecret.length < 32) problems.push('AUTH_CODE_SECRET must be at least 32 characters');

  const smtpPort = Number(env.SMTP_PORT ?? 1025);
  const smtp = {
    host: env.SMTP_HOST ?? 'localhost',
    port: smtpPort,
    from: env.MAIL_FROM ?? 'Kidili <no-reply@jamii-air.local>',
    user: env.SMTP_USER || null,
    password: env.SMTP_PASSWORD || null,
    // 465 is implicit TLS; 587 and 2525 start plain and upgrade with STARTTLS, which nodemailer
    // does on its own. Mailpit on 1025 is neither, and wants no credentials.
    secure: parseBoolean(env.SMTP_SECURE ?? String(smtpPort === 465)) ?? false,
  };
  if (!Number.isInteger(smtp.port) || smtp.port < 1 || smtp.port > 65535) problems.push('SMTP_PORT must be an integer 1–65535');
  // Half a credential is a misconfiguration that only shows up as a provider rejecting mail.
  if ((smtp.user === null) !== (smtp.password === null)) problems.push('SMTP_USER and SMTP_PASSWORD must be set together, or neither');

  const mediaBaseUrl = (env.MEDIA_BASE_URL ?? `http://localhost:${env.MINIO_API_PORT ?? 9000}/${env.S3_BUCKET ?? 'jamii-air-media-local'}`)
    .replace(/\/+$/, '');
  if (!/^https?:\/\/.+/.test(mediaBaseUrl)) problems.push('MEDIA_BASE_URL must be an http(s) URL');

  const redisUrl = env.REDIS_URL ?? '';
  if (!/^rediss?:\/\//.test(redisUrl)) problems.push('REDIS_URL must be a redis:// URL');

  const s3: S3Config = {
    endpoint: (env.S3_ENDPOINT ?? '').replace(/\/+$/, ''),
    publicEndpoint: (env.S3_PUBLIC_ENDPOINT || env.S3_ENDPOINT || '').replace(/\/+$/, ''),
    region: env.S3_REGION ?? 'us-east-1',
    bucket: env.S3_BUCKET ?? '',
    accessKeyId: env.S3_ACCESS_KEY_ID ?? '',
    secretAccessKey: env.S3_SECRET_ACCESS_KEY ?? '',
  };
  if (!/^https?:\/\/.+/.test(s3.endpoint)) problems.push('S3_ENDPOINT must be an http(s) URL');
  for (const [name, value] of [['S3_BUCKET', s3.bucket], ['S3_ACCESS_KEY_ID', s3.accessKeyId], ['S3_SECRET_ACCESS_KEY', s3.secretAccessKey]]) {
    if (!value) problems.push(`${name} is required`);
  }

  const links: LinksConfig = {
    webBaseUrl: (env.PUBLIC_WEB_URL || `http://localhost:${port}`).replace(/\/+$/, ''),
    androidPackage: env.ANDROID_PACKAGE || null,
    androidCertSha256: (env.ANDROID_CERT_SHA256 ?? '').split(',').map((v) => v.trim().toUpperCase()).filter(Boolean),
    iosAppId: env.IOS_APP_ID || null,
    iosStoreUrl: env.IOS_STORE_URL || null,
  };
  if (!/^https?:\/\/.+/.test(links.webBaseUrl)) problems.push('PUBLIC_WEB_URL must be an http(s) URL');
  if (links.androidPackage && !/^[a-zA-Z][\w]*(\.[a-zA-Z][\w]*)+$/.test(links.androidPackage)) problems.push('ANDROID_PACKAGE must be a Java package name, e.g. com.example.app');
  if (links.androidCertSha256.some((f) => !/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(f))) problems.push('ANDROID_CERT_SHA256 must be comma-separated SHA-256 fingerprints (AA:BB:…, 32 bytes)');
  if (links.iosAppId && !/^[A-Z0-9]{10}\.[\w.-]+$/.test(links.iosAppId)) problems.push('IOS_APP_ID must be <TeamID>.<bundleId>');
  if (links.iosStoreUrl && !/^https:\/\/.+/.test(links.iosStoreUrl)) problems.push('IOS_STORE_URL must be an https URL');

  const push: PushConfig = {
    apiUrl: (env.EXPO_PUSH_API_URL || 'https://exp.host/--/api/v2/push').replace(/\/+$/, ''),
    accessToken: env.EXPO_ACCESS_TOKEN || null,
  };
  if (!/^https?:\/\/.+/.test(push.apiUrl)) problems.push('EXPO_PUSH_API_URL must be an http(s) URL');

  const admin: AdminConfig = {
    jwtSecret: env.ADMIN_JWT_SECRET ?? '',
    totpKey: env.ADMIN_TOTP_KEY ?? '',
    origin: (env.ADMIN_ORIGIN || 'http://localhost:5173').replace(/\/+$/, ''),
    totpRequired: parseBoolean(env.ADMIN_TOTP_REQUIRED ?? 'true') ?? true,
    setPasswords: parseBoolean(env.ADMIN_SET_PASSWORDS ?? 'false') ?? false,
  };
  if (parseBoolean(env.ADMIN_TOTP_REQUIRED ?? 'true') === undefined) problems.push('ADMIN_TOTP_REQUIRED must be true or false');
  if (nodeEnv === 'production' && !admin.totpRequired) problems.push('ADMIN_TOTP_REQUIRED cannot be false in production');
  if (parseBoolean(env.ADMIN_SET_PASSWORDS ?? 'false') === undefined) problems.push('ADMIN_SET_PASSWORDS must be true or false');
  if (nodeEnv === 'production' && admin.setPasswords) problems.push('ADMIN_SET_PASSWORDS cannot be true in production');
  if (admin.jwtSecret.length < 32) problems.push('ADMIN_JWT_SECRET must be at least 32 characters');
  if (admin.totpKey.length < 32) problems.push('ADMIN_TOTP_KEY must be at least 32 characters');
  const secrets = [jwtAccessSecret, authCodeSecret, admin.jwtSecret, admin.totpKey].filter(Boolean);
  if (new Set(secrets).size !== secrets.length) problems.push('JWT_ACCESS_SECRET, AUTH_CODE_SECRET, ADMIN_JWT_SECRET and ADMIN_TOTP_KEY must all differ');
  if (!/^https?:\/\/[^/]+$/.test(admin.origin)) problems.push('ADMIN_ORIGIN must be an origin, e.g. https://admin.example.com');

  const lipa: LipaConfig = { merchantAuthUrl: env.LIPA_MERCHANT_SHOP_AUTH?.trim() || null };
  if (lipa.merchantAuthUrl && !/^https?:\/\/.+/.test(lipa.merchantAuthUrl)) problems.push('LIPA_MERCHANT_SHOP_AUTH must be an http(s) URL');

  const payments = loadPayments(env, nodeEnv, links.webBaseUrl, problems);

  const minAppVersion = env.MIN_APP_VERSION?.trim() || null;
  if (minAppVersion && !/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(minAppVersion)) problems.push('MIN_APP_VERSION must look like 1.2.0');

  const trustProxy = parseTrustProxy(env.TRUST_PROXY, problems);

  if (problems.length > 0) throw new ConfigError(problems);
  return new AppConfig({
    nodeEnv, port, databaseUrl, logLevel, requireInvite: requireInvite!, jwtAccessSecret, authCodeSecret, smtp, mediaBaseUrl, redisUrl, s3, links, push, admin, lipa, payments,
    minAppVersion, trustProxy,
  });
}

/** PAYMENTS_PROVIDER and the gateway settings (integration §6; security doc SP-01, SP-03, SP-09). */
function loadPayments(env: NodeJS.ProcessEnv, nodeEnv: NodeEnv, webBaseUrl: string, problems: string[]): PaymentsConfig {
  const provider = (env.PAYMENTS_PROVIDER?.trim() || (nodeEnv === 'production' ? 'off' : 'fake')) as PaymentsConfig['provider'];
  if (!['fake', 'jamii', 'off'].includes(provider)) problems.push('PAYMENTS_PROVIDER must be fake, jamii or off');
  if (provider === 'fake' && nodeEnv === 'production') problems.push('PAYMENTS_PROVIDER cannot be fake in production');

  const statusQueryAllChannels = parseBoolean(env.JAMII_STATUS_QUERY_ALL_CHANNELS ?? 'false');
  if (statusQueryAllChannels === undefined) problems.push('JAMII_STATUS_QUERY_ALL_CHANNELS must be true or false');
  const fakeDelayMs = Number(env.FAKE_PAYMENT_DELAY_MS ?? 3000);
  if (!Number.isInteger(fakeDelayMs) || fakeDelayMs < 0 || fakeDelayMs > 60_000) problems.push('FAKE_PAYMENT_DELAY_MS must be 0–60000');
  const returnBaseUrl = (env.PAYMENT_RETURN_BASE_URL?.trim() || `${webBaseUrl}/api/v1/pay/return`).replace(/\/+$/, '');
  // The default follows PUBLIC_WEB_URL, which is checked on its own.
  if (env.PAYMENT_RETURN_BASE_URL?.trim() && !/^https?:\/\/.+/.test(returnBaseUrl)) problems.push('PAYMENT_RETURN_BASE_URL must be an http(s) URL');

  const jamii = provider === 'jamii' ? loadJamii(env, nodeEnv, problems) : null;

  const listed = (env.PAYMENT_CHANNELS?.trim() || PAYMENT_CHANNELS.join(',')).split(',').map((c) => c.trim().toUpperCase()).filter(Boolean);
  const unknown = listed.filter((c) => !(PAYMENT_CHANNELS as readonly string[]).includes(c));
  if (unknown.length) problems.push(`PAYMENT_CHANNELS has unknown channel(s): ${unknown.join(', ')}`);
  // With the real gateway, card needs the card host's settings.
  const channels = provider === 'off' ? [] : PAYMENT_CHANNELS.filter((c) => listed.includes(c) && !(c === 'CARD' && provider === 'jamii' && !jamii?.card));

  return { provider, channels, returnBaseUrl, statusQueryAllChannels: statusQueryAllChannels ?? false, fakeDelayMs, jamii };
}

/**
 * The gateway's production addresses (integration §2; owner 2026-12-01: external APIs use the production
 * base URL). The variables override them. 10.26.203.99 is private: the host must be on that network.
 */
export const JAMII_PRODUCTION_BASE_URL = 'http://10.26.203.99:8444';
export const CARD_PRODUCTION_BASE_URL = 'https://selfcare.kimtandao.co.tz';

function loadJamii(env: NodeJS.ProcessEnv, nodeEnv: NodeEnv, problems: string[]): JamiiConfig | null {
  const required = (name: string): string => {
    const v = env[name]?.trim() ?? '';
    if (!v) problems.push(`${name} is required when PAYMENTS_PROVIDER=jamii`);
    return v;
  };
  const url = (name: string, fallback?: string): string => {
    const v = (env[name]?.trim() || fallback?.trim() || '').replace(/\/+$/, '');
    if (!/^https?:\/\/.+/.test(v)) problems.push(`${name} must be an http(s) URL`);
    return v;
  };
  const secret = (name: string): string => {
    const v = required(name);
    if (v && v.length < 32) problems.push(`${name} must be at least 32 characters`);
    return v;
  };

  const baseUrl = url('JAMII_GW_BASE_URL', JAMII_PRODUCTION_BASE_URL);
  const pushBaseUrl = url('JAMII_GW_PUSH_BASE_URL', baseUrl);
  const clientId = required('JAMII_GW_CLIENT_ID');
  const clientSecret = secret('JAMII_GW_CLIENT_SECRET');
  const kid = required('JAMII_GW_KID');
  const gatewayPublicKey = readKey(env.JAMII_GW_PUBLIC_KEY_FILE, 'JAMII_GW_PUBLIC_KEY_FILE', 'public', problems);
  const channelId = required('JAMII_GW_CHANNEL_ID');
  const extSystemCode = required('JAMII_GW_EXT_SYSTEM_CODE');
  const requestedByCode = required('JAMII_GW_REQUESTED_BY_CODE');
  const fspCode = env.JAMII_GW_FSP_CODE?.trim() || '501';
  const callbackUrl = url('JAMII_CALLBACK_URL');
  const callbackClientId = required('JAMII_CALLBACK_CLIENT_ID');
  const callbackClientSecret = secret('JAMII_CALLBACK_CLIENT_SECRET');
  if (clientSecret && clientSecret === callbackClientSecret) problems.push('JAMII_GW_CLIENT_SECRET and JAMII_CALLBACK_CLIENT_SECRET must differ');

  const callbackKeys = new Map<string, KeyObject>();
  const callbackKid = required('JAMII_CALLBACK_KID');
  const current = readKey(env.JAMII_CALLBACK_PRIVATE_KEY_FILE, 'JAMII_CALLBACK_PRIVATE_KEY_FILE', 'private', problems);
  if (current && callbackKid) callbackKeys.set(callbackKid, current);
  // During a key rotation (SP-10) the old key stays loaded until the gateway has switched.
  if (env.JAMII_CALLBACK_PREVIOUS_KID?.trim() || env.JAMII_CALLBACK_PREVIOUS_PRIVATE_KEY_FILE?.trim()) {
    const oldKid = required('JAMII_CALLBACK_PREVIOUS_KID');
    const old = readKey(env.JAMII_CALLBACK_PREVIOUS_PRIVATE_KEY_FILE, 'JAMII_CALLBACK_PREVIOUS_PRIVATE_KEY_FILE', 'private', problems);
    if (old && oldKid) callbackKeys.set(oldKid, old);
  }

  const callbackAllowedIps = (env.JAMII_CALLBACK_ALLOWED_IPS ?? '').split(',').map((v) => v.trim()).filter(Boolean);
  if (callbackAllowedIps.length === 0) problems.push('JAMII_CALLBACK_ALLOWED_IPS is required when PAYMENTS_PROVIDER=jamii (SP-03)');
  const badIps = callbackAllowedIps.filter((ip) => !isIP(ip));
  if (badIps.length) problems.push(`JAMII_CALLBACK_ALLOWED_IPS must be IP addresses (not: ${badIps.join(', ')})`);
  const replayWindowS = Number(env.JAMII_CALLBACK_REPLAY_WINDOW_S ?? 300);
  if (!Number.isInteger(replayWindowS) || replayWindowS < 30 || replayWindowS > 900) {
    problems.push('JAMII_CALLBACK_REPLAY_WINDOW_S must be 30–900 (it cannot be switched off)');
  }

  // Card (G4, G5) is optional: the merchant code and API key together, or neither.
  const cardSet = ['CARD_GW_MERCHANT_CODE', 'CARD_GW_API_KEY'].filter((n) => env[n]?.trim());
  let card: JamiiConfig['card'] = null;
  if (cardSet.length === 2) {
    card = { baseUrl: url('CARD_GW_BASE_URL', CARD_PRODUCTION_BASE_URL), merchantCode: env.CARD_GW_MERCHANT_CODE!.trim(), apiKey: env.CARD_GW_API_KEY!.trim() };
    if (nodeEnv === 'production' && !card.baseUrl.startsWith('https://')) problems.push('CARD_GW_BASE_URL must be https in production (SP-12)');
  } else if (cardSet.length > 0) {
    problems.push('CARD_GW_MERCHANT_CODE and CARD_GW_API_KEY must be set together, or neither');
  }

  if (!gatewayPublicKey || callbackKeys.size === 0) return null;
  return {
    baseUrl, pushBaseUrl, clientId, clientSecret, kid, gatewayPublicKey, channelId, extSystemCode, requestedByCode, fspCode,
    callbackUrl, callbackClientId, callbackClientSecret, callbackKeys, callbackAllowedIps, replayWindowS, card,
  };
}

/** An RSA key from a PEM file, at least 2048 bits (SP-09). Null (with a problem) when missing or unusable. */
function readKey(path: string | undefined, name: string, kind: 'public' | 'private', problems: string[]): KeyObject | null {
  if (!path?.trim()) {
    problems.push(`${name} is required when PAYMENTS_PROVIDER=jamii`);
    return null;
  }
  try {
    const pem = readFileSync(path.trim(), 'utf8');
    const key = kind === 'public' ? createPublicKey(pem) : createPrivateKey(pem);
    if (key.asymmetricKeyType !== 'rsa' || (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) {
      problems.push(`${name} must be an RSA key of at least 2048 bits`);
      return null;
    }
    return key;
  } catch (error) {
    problems.push(`${name} cannot be read as a ${kind} key (${error instanceof Error ? error.message.split('\n')[0] : 'unreadable'})`);
    return null;
  }
}

const PROXY_NAMES = new Set(['loopback', 'linklocal', 'uniquelocal']);

/** TRUST_PROXY: unset → false; "1"…"5" → hops; else a comma list of names, IPs and CIDRs. */
function parseTrustProxy(raw: string | undefined, problems: string[]): AppConfig['trustProxy'] {
  const value = raw?.trim();
  if (!value || value === 'false') return false;
  if (/^\d+$/.test(value)) {
    const hops = Number(value);
    if (hops >= 1 && hops <= 5) return hops;
    problems.push('TRUST_PROXY as a hop count must be 1–5');
    return false;
  }
  const entries = value.split(',').map((entry) => entry.trim()).filter(Boolean);
  const bad = entries.filter((entry) => {
    if (PROXY_NAMES.has(entry)) return false;
    const [address, prefix, extra] = entry.split('/');
    const version = isIP(address ?? '');
    if (!version || extra !== undefined) return true;
    return prefix !== undefined && !(/^\d+$/.test(prefix) && Number(prefix) <= (version === 4 ? 32 : 128));
  });
  if (bad.length > 0 || entries.length === 0) {
    problems.push(`TRUST_PROXY must be a hop count, or IPs / CIDRs / loopback, linklocal, uniquelocal (not: ${bad.join(', ') || value})`);
    return false;
  }
  return entries;
}

function checkDatabaseUrl(value: string, migrationUrl: string | undefined): string[] {
  if (!value) return ['DATABASE_URL is required'];
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return ['DATABASE_URL is not a valid URL'];
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) return ['DATABASE_URL must be a postgresql:// URL'];
  const user = decodeURIComponent(url.username);
  if (FORBIDDEN_DB_USERS.includes(user)) {
    return [`DATABASE_URL must use the runtime role (jamii_app), not ${user} (SR-02)`];
  }
  if (migrationUrl && migrationUrl === value) {
    return ['DATABASE_URL must differ from MIGRATION_DATABASE_URL (SR-02)'];
  }
  return [];
}

function parseBoolean(value: string): boolean | undefined {
  if (['true', '1'].includes(value.toLowerCase())) return true;
  if (['false', '0'].includes(value.toLowerCase())) return false;
  return undefined;
}
