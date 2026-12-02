// Payment settings a super-admin changes in the portal (owner, 2026-12-02; Schema §33): the addresses the
// gateway's callbacks may come from, Kidili's wait for the gateway's answer, and how long a PIN prompt is
// waited for. Each process (API, worker) reads them every 30 seconds and at once after a change it made;
// an empty or null value means the server's own (JAMII_CALLBACK_ALLOWED_IPS, 15 s, 3 minutes).
//
// The callback route also remembers the addresses it refused for not being allowed (in Redis, a week),
// so the portal can show them and an admin can allow the gateway's new address without reading logs.
import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { AppConfig } from '../../config/app-config.js';
import { PaymentsProcedures, type PaymentSettingsRow } from '../db-procedures/payments.procedures.js';
import { REDIS } from '../queue/queue.module.js';

export const DEFAULT_GATEWAY_TIMEOUT_MS = 15_000;
export const DEFAULT_PUSH_WAIT_SECONDS = 180;
const REFRESH_MS = 30_000;
const REFUSED_KEY = 'payments:callback-refused-sources';
const REFUSED_KEEP = 20;
const REFUSED_TTL_S = 7 * 24 * 3600;

export interface RefusedSource { ip: string; at: string }

/** The values in force, and where each comes from. */
export interface EffectivePaymentSettings {
  callbackAllowedIps: string[];
  gatewayTimeoutMs: number;
  pushWaitSeconds: number;
}

@Injectable()
export class PaymentSettings implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Payments');
  private row: PaymentSettingsRow | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly config: AppConfig,
    private readonly procedures: PaymentsProcedures,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.refresh();
    this.timer = setInterval(() => void this.refresh(), REFRESH_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Reads the row again; on a failure keeps what it had, so a database blip changes nothing. */
  async refresh(): Promise<void> {
    try {
      this.row = await this.procedures.paymentSettings();
    } catch (error) {
      this.logger.warn({ err: error }, 'payment settings not read; keeping the last ones');
    }
  }

  /** What the server itself says, before the portal. */
  serverDefaults(): EffectivePaymentSettings {
    return {
      callbackAllowedIps: this.config.payments.jamii?.callbackAllowedIps ?? [],
      gatewayTimeoutMs: DEFAULT_GATEWAY_TIMEOUT_MS,
      pushWaitSeconds: DEFAULT_PUSH_WAIT_SECONDS,
    };
  }

  /** The portal's own values (empty / null = not set there). */
  portal(): PaymentSettingsRow | null {
    return this.row;
  }

  current(): EffectivePaymentSettings {
    const d = this.serverDefaults();
    const ips = this.row?.callback_allowed_ips ?? [];
    return {
      callbackAllowedIps: ips.length ? ips : d.callbackAllowedIps,
      gatewayTimeoutMs: this.row?.gateway_timeout_ms ?? d.gatewayTimeoutMs,
      pushWaitSeconds: this.row?.push_wait_seconds ?? d.pushWaitSeconds,
    };
  }

  callbackAllowedIps(): string[] {
    return this.current().callbackAllowedIps;
  }

  gatewayTimeoutMs(): number {
    return this.current().gatewayTimeoutMs;
  }

  pushWaitSeconds(): number {
    return this.current().pushWaitSeconds;
  }

  /** A callback refused because of where it came from: kept for the portal (never blocks the answer). */
  async noteRefusedSource(ip: string): Promise<void> {
    try {
      await this.redis.multi()
        .lpush(REFUSED_KEY, JSON.stringify({ ip, at: new Date().toISOString() }))
        .ltrim(REFUSED_KEY, 0, REFUSED_KEEP - 1)
        .expire(REFUSED_KEY, REFUSED_TTL_S)
        .exec();
    } catch (error) {
      this.logger.warn({ err: error }, 'refused callback source not recorded');
    }
  }

  /** The addresses refused in the last week, newest first, one entry per address. */
  async refusedSources(): Promise<RefusedSource[]> {
    const raw = await this.redis.lrange(REFUSED_KEY, 0, REFUSED_KEEP - 1);
    const seen = new Map<string, RefusedSource>();
    for (const item of raw) {
      try {
        const r = JSON.parse(item) as RefusedSource;
        if (typeof r.ip === 'string' && typeof r.at === 'string' && !seen.has(r.ip)) seen.set(r.ip, r);
      } catch {
        // a damaged entry is skipped
      }
    }
    return [...seen.values()];
  }
}
