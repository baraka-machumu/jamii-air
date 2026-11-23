import { Module } from '@nestjs/common';
import { OrdersCoreModule } from '../orders/orders-core.module.js';
import { PaymentCallbackController } from './payment-callback.controller.js';
import { PaymentEngine } from './payment-engine.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';

@Module({
  imports: [OrdersCoreModule],
  controllers: [PaymentsController, PaymentCallbackController],
  providers: [PaymentEngine, PaymentsService],
  exports: [PaymentEngine],
})
export class PaymentsModule {}
