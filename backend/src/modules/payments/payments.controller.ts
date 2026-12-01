// /api/v1/payments and /orders/:id/payments (design §5.3, §7.3; integration §5; security doc SP-07,
// SP-17). User token required. The callback and the card return page are in payment-callback.controller.ts.
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { type AuthUser, CurrentUser } from '../../common/auth/auth.decorators.js';
import { IdempotencyKey } from '../../common/http/request-headers.js';
import { Payment, PaymentChannels, PaymentPage, PaymentsQuery, StartPaymentDto } from './payments.dto.js';
import { PaymentsService } from './payments.service.js';

const MINUTE = 60_000;
const HOUR = 3_600_000;

@ApiTags('payments')
@ApiBearerAuth()
@Controller()
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get('payments')
  @ApiOperation({ summary: 'Payment history, newest first: my payments (role=buyer), or the money my shop received (role=seller)' })
  @ApiResponse({ status: 200, type: PaymentPage })
  list(@CurrentUser() user: AuthUser, @Query() q: PaymentsQuery): Promise<PaymentPage> {
    return this.payments.list(user.id, q);
  }

  @Get('payments/channels')
  @ApiOperation({ summary: 'The ways to pay offered now (integration §5); switched on and off on the server' })
  @ApiResponse({ status: 200, type: PaymentChannels })
  channels(): PaymentChannels {
    return this.payments.channels();
  }

  @Post('orders/:id/payments')
  @HttpCode(201)
  @Throttle({ default: { limit: 30, ttl: HOUR } })
  @ApiOperation({ summary: 'Pay an order: a PIN prompt on the phone, the card page, or the QR (design §5.3). One at a time per order' })
  @ApiHeader({ name: 'Idempotency-Key', required: false, description: 'A repeat returns the same attempt, and prompts no one again' })
  @ApiResponse({ status: 201, type: Payment })
  start(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: StartPaymentDto, @IdempotencyKey() key?: string): Promise<Payment> {
    return this.payments.start(user.id, id, dto, key);
  }

  @Get('payments/:id')
  @ApiOperation({ summary: 'A payment attempt: the pay screen polls it every 5 s besides the live event (design §7.3)' })
  @ApiResponse({ status: 200, type: Payment })
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<Payment> {
    return this.payments.get(user.id, id);
  }

  @Post('payments/:id/check')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: MINUTE } })
  @ApiOperation({ summary: 'Back from the card page, or "I’ve paid": the API asks the gateway; coming back proves nothing (SP-17)' })
  @ApiResponse({ status: 200, type: Payment })
  check(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<Payment> {
    return this.payments.check(user.id, id);
  }
}
