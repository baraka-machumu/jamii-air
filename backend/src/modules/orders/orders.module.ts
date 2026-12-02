import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module.js';
import { OrdersCoreModule } from './orders-core.module.js';
import { CartController, OrdersController, ReceiptsController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';
import { Receipts } from './receipts.js';

@Module({
  imports: [OrdersCoreModule, PaymentsModule],
  controllers: [CartController, OrdersController, ReceiptsController],
  providers: [OrdersService, Receipts],
  exports: [OrdersService],
})
export class OrdersModule {}
