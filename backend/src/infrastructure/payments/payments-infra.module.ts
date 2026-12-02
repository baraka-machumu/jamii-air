// The payment provider for the API and the worker: the fake or the Jamii gateway, by
// PAYMENTS_PROVIDER (integration §6; the config refuses the fake in production), and the live order
// events both publish (design §7).
import { Global, Module } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { AppConfig } from '../../config/app-config.js';
import { REDIS } from '../queue/queue.module.js';
import { FakePaymentProvider } from './fake-payment.provider.js';
import { OrderEvents } from '../realtime/order-events.js';
import { JamiiGatewayProvider } from './jamii-gateway.provider.js';
import { NoPaymentProvider, PAYMENT_PROVIDER, type PaymentProvider } from './payment-provider.js';
import { PaymentSettings } from './payment-settings.js';

@Global()
@Module({
  providers: [
    OrderEvents,
    PaymentSettings,
    {
      provide: PAYMENT_PROVIDER,
      inject: [AppConfig, REDIS, PaymentSettings],
      useFactory: (config: AppConfig, redis: Redis, settings: PaymentSettings): PaymentProvider => {
        if (config.payments.provider === 'jamii' && config.payments.jamii) {
          return new JamiiGatewayProvider(config.payments.jamii, redis, Date.now, settings);
        }
        if (config.payments.provider === 'fake') return new FakePaymentProvider(config, redis);
        return new NoPaymentProvider();
      },
    },
  ],
  exports: [PAYMENT_PROVIDER, OrderEvents, PaymentSettings],
})
export class PaymentsInfraModule {}
