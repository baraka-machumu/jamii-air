import { Module } from '@nestjs/common';
import { OrdersCoreModule } from '../orders/orders-core.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { DeliveriesController } from './deliveries.controller.js';
import { DeliveriesService } from './deliveries.service.js';

@Module({
  imports: [OrdersCoreModule, OrdersModule],
  controllers: [DeliveriesController],
  providers: [DeliveriesService],
})
export class DeliveriesModule {}
