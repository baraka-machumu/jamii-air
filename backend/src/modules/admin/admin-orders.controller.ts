// /api/v1/admin — Shops → Orders and Payments (design §14; security doc SP-19). Any admin role. Every
// money action needs a note and is audited by its procedure; viewing an order's location trail is
// audited too, and only allowed once a problem was raised on it.
import { Body, Controller, Get, HttpCode, Injectable, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AdminAuth, type AuthAdmin, CurrentAdmin } from '../../common/admin-auth/admin-auth.js';
import { clampLimit, decodeCursor, toPage } from '../../common/pagination/cursor.js';
import { AdminOrdersProcedures } from '../../infrastructure/db-procedures/admin-orders.procedures.js';
import { HandoverCodes } from '../orders/handover-codes.js';
import { OrderNotifier } from '../orders/order-notifier.js';
import {
  AdminOrder, AdminOrderChange, AdminOrderLocations, AdminOrderPage, AdminOrdersQuery, AdminPaymentPage, AdminPaymentResolution,
  AdminPaymentResultPage, AdminPaymentResultsQuery, AdminPaymentsQuery, DecideProblemDto, ResolvePaymentDto,
} from './admin-orders.dto.js';
import { NoteDto } from './admin.dto.js';
import { AdminService } from './admin.service.js';

@Injectable()
export class AdminOrdersService {
  constructor(
    private readonly procedures: AdminOrdersProcedures,
    private readonly admin: AdminService,
    private readonly codes: HandoverCodes,
    private readonly notifier: OrderNotifier,
  ) {}

  async orders(adminId: string, q: AdminOrdersQuery) {
    const size = clampLimit(q.limit);
    const rows = await this.procedures.list(adminId, { status: q.status ?? null, flag: q.flag ?? null, query: q.q?.trim() || null }, decodeCursor(q.cursor), size);
    return toPage(rows, size, (r) => ({ time: r.created_at!, id: r.order_id! }), (r) => this.admin.toPortal(r));
  }

  async order(adminId: string, orderId: string) {
    return this.admin.toPortal(await this.procedures.get(adminId, orderId));
  }

  async locations(adminId: string, orderId: string) {
    return { items: (await this.procedures.locations(adminId, orderId)).map((r) => this.admin.toPortal(r)) };
  }

  async payments(adminId: string, q: AdminPaymentsQuery) {
    const size = clampLimit(q.limit);
    const rows = await this.procedures.payments(adminId, { status: q.status ?? null, flag: q.flag ?? null }, decodeCursor(q.cursor), size);
    return toPage(rows, size, (r) => ({ time: r.created_at!, id: r.attempt_id! }), (r) => this.admin.toPortal(r));
  }

  async results(adminId: string, q: AdminPaymentResultsQuery) {
    const size = clampLimit(q.limit);
    const rows = await this.procedures.results(adminId, q.processing ?? null, decodeCursor(q.cursor), size);
    return toPage(rows, size, (r) => ({ time: r.received_at!, id: r.result_id! }), (r) => this.admin.toPortal(r));
  }

  async resolve(adminId: string, attemptId: string, dto: ResolvePaymentDto): Promise<AdminPaymentResolution> {
    const r = await this.procedures.resolvePayment(adminId, attemptId, dto.succeeded, dto.note, this.codes.make());
    this.notifier.order({ orderId: r.order_id, status: r.order_status, flags: r.flags, seq: r.seq, to: [r.buyer_id, r.seller_id] });
    this.notifier.payment(r.buyer_id, { attemptId, orderId: r.order_id, status: r.status, seq: r.seq });
    await this.notifier.push(r.notification_ids ?? []);
    return { attemptId, status: r.status!, orderId: r.order_id!, orderStatus: r.order_status, flags: r.flags ?? [] };
  }

  async decideProblem(adminId: string, orderId: string, dto: DecideProblemDto): Promise<AdminOrderChange> {
    const r = await this.procedures.decideProblem(adminId, orderId, dto.refunded, dto.note);
    this.notifier.order({ orderId, status: r.order_status, seq: r.seq, to: [r.buyer_id, r.seller_id] });
    return { orderId, status: r.order_status, flags: [] };
  }

  async recordRefund(adminId: string, orderId: string, note: string): Promise<AdminOrderChange> {
    const r = await this.procedures.recordRefund(adminId, orderId, note);
    this.notifier.order({ orderId, status: r.order_status, flags: r.flags, seq: r.seq, to: [r.buyer_id, r.seller_id] });
    return { orderId, status: r.order_status, flags: r.flags ?? [] };
  }

  async unlockHandover(adminId: string, orderId: string, note: string): Promise<AdminOrderChange> {
    await this.procedures.unlockHandover(adminId, orderId, note);
    return { orderId, status: null, flags: [] };
  }
}

@ApiTags('admin')
@ApiBearerAuth()
@AdminAuth()
@Controller('admin')
export class AdminOrdersController {
  constructor(private readonly orders: AdminOrdersService) {}

  @Get('orders')
  @ApiOperation({ summary: 'Shops → Orders: by state, flag or search, newest first' })
  @ApiResponse({ status: 200, type: AdminOrderPage })
  list(@CurrentAdmin() a: AuthAdmin, @Query() q: AdminOrdersQuery) {
    return this.orders.orders(a.id, q);
  }

  @Get('orders/:id')
  @ApiOperation({ summary: 'An order: items, people, timeline, bill, attempts (masked gateway request and answer), callbacks, delivery' })
  @ApiResponse({ status: 200, type: AdminOrder })
  get(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.order(a.id, id);
  }

  @Post('orders/:id/locations')
  @HttpCode(200)
  @ApiOperation({ summary: 'The agent’s location trail: only after a problem was raised; every look is audited (SP-15, SP-19)' })
  @ApiResponse({ status: 200, type: AdminOrderLocations })
  locations(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.locations(a.id, id);
  }

  @Post('orders/:id/problem/decide')
  @HttpCode(200)
  @ApiOperation({ summary: 'Decide a problem: REFUNDED (the seller refunded) or COMPLETED' })
  @ApiResponse({ status: 200, type: AdminOrderChange })
  decide(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DecideProblemDto) {
    return this.orders.decideProblem(a.id, id, dto);
  }

  @Post('orders/:id/refund-recorded')
  @HttpCode(200)
  @ApiOperation({ summary: 'The seller refunded the buyer (Refund owed is cleared)' })
  @ApiResponse({ status: 200, type: AdminOrderChange })
  refund(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: NoteDto) {
    return this.orders.recordRefund(a.id, id, dto.note);
  }

  @Post('orders/:id/handover/unlock')
  @HttpCode(200)
  @ApiOperation({ summary: 'Unlock a handover locked after five wrong codes' })
  @ApiResponse({ status: 200, type: AdminOrderChange })
  unlock(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: NoteDto) {
    return this.orders.unlockHandover(a.id, id, dto.note);
  }

  @Get('payments')
  @ApiOperation({ summary: 'Shops → Payments: attempts by state (HELD waits for review) or the order’s flag (DOUBLE_PAID, REFUND_OWED)' })
  @ApiResponse({ status: 200, type: AdminPaymentPage })
  payments(@CurrentAdmin() a: AuthAdmin, @Query() q: AdminPaymentsQuery) {
    return this.orders.payments(a.id, q);
  }

  @Get('payment-results')
  @ApiOperation({ summary: 'Every callback and status answer, applied or not (UNMATCHED: for no bill of ours)' })
  @ApiResponse({ status: 200, type: AdminPaymentResultPage })
  results(@CurrentAdmin() a: AuthAdmin, @Query() q: AdminPaymentResultsQuery) {
    return this.orders.results(a.id, q);
  }

  @Post('payments/:id/resolve')
  @HttpCode(200)
  @ApiOperation({ summary: 'Resolve a held payment after checking the gateway’s record: settle it or fail it' })
  @ApiResponse({ status: 200, type: AdminPaymentResolution })
  resolve(@CurrentAdmin() a: AuthAdmin, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ResolvePaymentDto) {
    return this.orders.resolve(a.id, id, dto);
  }
}
