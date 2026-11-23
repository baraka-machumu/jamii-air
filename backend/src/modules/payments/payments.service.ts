// Paying an order, for the app (design §5.3). The engine does the work; this shapes the answers.
import { Injectable } from '@nestjs/common';
import { ApiError } from '../../common/errors/api-error.js';
import { idempotency } from '../../common/idempotency/idempotency-key.js';
import { AppConfig } from '../../config/app-config.js';
import { OrdersProcedures } from '../../infrastructure/db-procedures/orders.procedures.js';
import { normaliseMsisdn } from '../../infrastructure/payments/callback-fields.js';
import { isPushChannel } from '../../infrastructure/payments/payment-provider.js';
import { PaymentEngine, type PaymentView } from './payment-engine.js';
import type { Payment, PaymentChannels, StartPaymentDto } from './payments.dto.js';

const CHANNEL_NAMES: Record<string, string> = {
  MPESA: 'M-Pesa', MIXX: 'Mixx by Yas', AIRTEL: 'Airtel Money', HALOPESA: 'HaloPesa', AZAMPESA: 'Azam Pesa', TPESA: 'T-Pesa',
  JAMII_WALLET: 'Jamii Wallet', CARD: 'Visa / Mastercard', QR: 'Scan to pay',
};

@Injectable()
export class PaymentsService {
  constructor(
    private readonly config: AppConfig,
    private readonly engine: PaymentEngine,
    private readonly orders: OrdersProcedures,
  ) {}

  channels(): PaymentChannels {
    return {
      channels: this.config.payments.channels.map((code) => ({
        code, name: CHANNEL_NAMES[code], kind: code === 'CARD' ? 'CARD' : code === 'QR' ? 'QR' : 'PUSH',
      })),
      testMode: this.engine.providerName === 'fake',
    };
  }

  async start(viewerId: string, orderId: string, dto: StartPaymentDto, key: string | undefined): Promise<Payment> {
    let msisdn: string | null = null;
    if (isPushChannel(dto.channel)) {
      // The number the buyer typed for this order (SP-07), or the one they gave at checkout.
      const raw = dto.msisdn ?? (await this.orders.get(viewerId, orderId)).phone ?? '';
      msisdn = normaliseMsisdn(raw);
      if (!msisdn) throw new ApiError(400, 'MSISDN_INVALID');
    }
    const { key: k, requestHash } = idempotency(key, { orderId, channel: dto.channel, msisdn });
    return toPayment(await this.engine.start(viewerId, orderId, dto.channel, msisdn, k, requestHash));
  }

  /** A plain read: the pay screen polls this every 5 s, so it never calls the gateway. */
  async get(viewerId: string, attemptId: string): Promise<Payment> {
    return toPayment(await this.engine.read(viewerId, attemptId));
  }

  async check(viewerId: string, attemptId: string): Promise<Payment> {
    return toPayment(await this.engine.check(viewerId, attemptId));
  }
}

export function toPayment(a: PaymentView): Payment {
  const iso = (t: Date | null) => t?.toISOString() ?? null;
  return {
    id: a.attempt_id!, orderId: a.order_id!, orderNumber: a.order_number!, orderStatus: a.order_status!, channel: a.channel!, status: a.status!,
    msisdn: a.msisdn, amountTzs: a.amount_tzs!, message: a.gateway_message, qrPayload: a.qr_payload, createdAt: a.created_at!.toISOString(),
    sentAt: iso(a.sent_at), expiresAt: iso(a.expires_at), settledAt: iso(a.settled_at), redirectUrl: a.redirectUrl ?? null,
  };
}
