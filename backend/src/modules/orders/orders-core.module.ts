import { Module } from '@nestjs/common';
import { HandoverCodes } from './handover-codes.js';
import { OrderNotifier } from './order-notifier.js';

/** What orders, payments, deliveries and the portal share: the handover codes and the live events. */
@Module({
  providers: [HandoverCodes, OrderNotifier],
  exports: [HandoverCodes, OrderNotifier],
})
export class OrdersCoreModule {}
