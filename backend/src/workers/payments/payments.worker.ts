// The payment and order jobs (design §7.4). BullMQ job schedulers, registered at start-up (upsert:
// restarts and several workers keep one schedule each), consumed one task at a time. Every task
// reads what is due from the database, so a lost job or a restart loses nothing.
//
//   payments-sweep            every 20 s  bill.issue (PENDING bills, with backoff), payment.timeout and
//                                         payment.card-poll (open attempts), order.payment-deadline
//   payments-reconcile        hourly      G5 for recent unpaid bills (only once Q-G4 allows)
//   orders-auto-complete      hourly      DELIVERED for 3 days with no problem → COMPLETED (P-7)
//   delivery-locations-purge  daily       location points 7 days after the delivery ended (SP-15)
import { Inject, Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { type Job, Queue, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { AppConfig } from '../../config/app-config.js';
import { DeliveriesProcedures } from '../../infrastructure/db-procedures/deliveries.procedures.js';
import { OrdersProcedures } from '../../infrastructure/db-procedures/orders.procedures.js';
import { createRedis, REDIS } from '../../infrastructure/queue/queue.module.js';
import { OrderNotifier } from '../../modules/orders/order-notifier.js';
import { PaymentEngine } from '../../modules/payments/payment-engine.js';

export const PAYMENTS_QUEUE = 'payments';
const TIMEZONE = 'Africa/Dar_es_Salaam';

export const PAYMENT_TASKS = ['payments-sweep', 'payments-reconcile', 'orders-auto-complete', 'delivery-locations-purge'] as const;
export type PaymentTask = (typeof PAYMENT_TASKS)[number];

const SCHEDULE: Record<PaymentTask, { every: number } | { pattern: string; tz: string }> = {
  'payments-sweep': { every: 20_000 },
  'payments-reconcile': { pattern: '5 * * * *', tz: TIMEZONE },
  'orders-auto-complete': { pattern: '20 * * * *', tz: TIMEZONE },
  'delivery-locations-purge': { pattern: '45 3 * * *', tz: TIMEZONE },
};

const MAX_BATCHES = 50;

@Injectable()
export class PaymentTasks {
  private readonly logger = new Logger(PaymentTasks.name);

  constructor(
    private readonly engine: PaymentEngine,
    private readonly orders: OrdersProcedures,
    private readonly deliveries: DeliveriesProcedures,
    private readonly notifier: OrderNotifier,
  ) {}

  async run(task: PaymentTask): Promise<number> {
    const started = performance.now();
    const handled = await this.dispatch(task);
    // The sweep runs every 20 s: log it only when it did something.
    if (handled > 0 || task !== 'payments-sweep') {
      this.logger.log({ task, handled, durationMs: Math.round(performance.now() - started) }, 'payment task done');
    }
    return handled;
  }

  private async dispatch(task: PaymentTask): Promise<number> {
    switch (task) {
      case 'payments-sweep':
        return (await this.engine.sweepBills()) + (await this.engine.sweepAttempts()) + (await this.engine.sweepOrders());
      case 'payments-reconcile':
        return this.engine.reconcile();
      case 'orders-auto-complete':
        return this.autoComplete();
      case 'delivery-locations-purge':
        return this.deliveries.purgeLocations();
    }
  }

  private async autoComplete(): Promise<number> {
    let total = 0;
    for (let i = 0; i < MAX_BATCHES; i++) {
      const rows = await this.orders.autoComplete(200);
      for (const r of rows) {
        this.notifier.order({ orderId: r.order_id, status: 'COMPLETED', seq: r.seq, to: [r.buyer_id, r.seller_id] });
        await this.notifier.push(r.notification_id);
      }
      total += rows.length;
      if (rows.length < 200) break;
    }
    return total;
  }
}

@Injectable()
export class PaymentsWorker implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(PaymentsWorker.name);
  private readonly queue: Queue<{ task: PaymentTask }>;
  private worker?: Worker<{ task: PaymentTask }>;

  constructor(
    private readonly config: AppConfig,
    private readonly tasks: PaymentTasks,
    @Inject(REDIS) redis: Redis,
  ) {
    this.queue = new Queue(PAYMENTS_QUEUE, { connection: redis });
  }

  async onModuleInit(): Promise<void> {
    for (const task of PAYMENT_TASKS) {
      await this.queue.upsertJobScheduler(task, SCHEDULE[task], {
        name: task,
        data: { task },
        opts: { attempts: 1, removeOnComplete: 100, removeOnFail: 500 },
      });
    }
    this.worker = new Worker<{ task: PaymentTask }>(PAYMENTS_QUEUE, (job: Job<{ task: PaymentTask }>) => this.tasks.run(job.data.task), {
      connection: createRedis(this.config.redisUrl),
      concurrency: 1, // the sweep calls the gateway; one task at a time keeps it gentle
    });
    this.worker.on('failed', (job, error) => this.logger.error({ task: job?.data.task, err: error }, 'payment task failed'));
    this.worker.on('error', (error) => this.logger.error({ err: error }, 'payments worker error'));
    this.logger.log({ tasks: PAYMENT_TASKS.length, provider: this.config.payments.provider }, 'payment schedule registered');
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close();
    await this.queue.close();
  }
}
