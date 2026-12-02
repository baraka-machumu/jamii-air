// /api/v1/cart, /checkout and /orders (design §4, §5.2, §6, §8.3, §10; Kidili K6c). User token required.
// Who may do what is the procedures' (SP-08): not yours and not found answer the same 404.
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiExcludeController, ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { type AuthUser, CurrentUser, Public } from '../../common/auth/auth.decorators.js';
import { IdempotencyKey } from '../../common/http/request-headers.js';
import {
  Cart, CartItemDto, CartItemState, CheckoutDto, ClearCartQuery, ClearedCart, EventsQuery, HandoverCode, Order, OrderEvents, OrderPage,
  OrdersQuery, ProblemDto, ReasonDto, ReceiptLink, ReceiptLinkDto, Sales, SalesQuery,
} from './orders.dto.js';
import { OrdersService } from './orders.service.js';
import { Receipts } from './receipts.js';

const HOUR = 3_600_000;

@ApiTags('cart')
@ApiBearerAuth()
@Controller('cart')
export class CartController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @ApiOperation({ summary: 'My cart, grouped by shop, with what changed since each line was added (design §4.1)' })
  @ApiResponse({ status: 200, type: Cart })
  cart(@CurrentUser() user: AuthUser): Promise<Cart> {
    return this.orders.cart(user.id);
  }

  @Put('items/:optionId')
  @Throttle({ default: { limit: 300, ttl: HOUR } })
  @ApiOperation({ summary: 'Set how many of a product option are in the cart (1–99; 0 removes it)' })
  @ApiResponse({ status: 200, type: CartItemState })
  setItem(@CurrentUser() user: AuthUser, @Param('optionId', ParseUUIDPipe) optionId: string, @Body() dto: CartItemDto): Promise<CartItemState> {
    return this.orders.setItem(user.id, optionId, dto.quantity);
  }

  @Delete('items/:optionId')
  @ApiOperation({ summary: 'Remove a line' })
  @ApiResponse({ status: 200, type: CartItemState })
  removeItem(@CurrentUser() user: AuthUser, @Param('optionId', ParseUUIDPipe) optionId: string): Promise<CartItemState> {
    return this.orders.setItem(user.id, optionId, 0);
  }

  @Delete()
  @ApiOperation({ summary: 'Empty one shop’s group' })
  @ApiResponse({ status: 200, type: ClearedCart })
  async clear(@CurrentUser() user: AuthUser, @Query() q: ClearCartQuery): Promise<ClearedCart> {
    return { removed: await this.orders.clearShop(user.id, q.sellerId) };
  }
}

@ApiTags('orders')
@ApiBearerAuth()
@Controller()
export class OrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly receipts: Receipts,
  ) {}

  @Post('checkout')
  @HttpCode(201)
  @Throttle({ default: { limit: 30, ttl: HOUR } })
  @ApiOperation({ summary: 'Check out one shop: an order awaiting payment, its stock held for 30 minutes, and its bill (design §5.2)' })
  @ApiHeader({ name: 'Idempotency-Key', required: false, description: 'A repeat returns the same order' })
  @ApiResponse({ status: 201, type: Order })
  checkout(@CurrentUser() user: AuthUser, @Body() dto: CheckoutDto, @IdempotencyKey() key?: string): Promise<Order> {
    return this.orders.checkout(user.id, dto, key);
  }

  @Get('orders')
  @ApiOperation({ summary: 'My orders (role=buyer) or my shop’s (role=seller), newest first' })
  @ApiResponse({ status: 200, type: OrderPage })
  list(@CurrentUser() user: AuthUser, @Query() q: OrdersQuery): Promise<OrderPage> {
    return this.orders.list(user.id, q);
  }

  @Get('orders/:id')
  @ApiOperation({ summary: 'An order: for its buyer, its seller, or the agent delivering it' })
  @ApiResponse({ status: 200, type: Order })
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<Order> {
    return this.orders.get(user.id, id);
  }

  @Get('me/sales')
  @ApiOperation({ summary: 'My shop → Sales summary: orders and money received per day, Tanzania time (K6 P8)' })
  @ApiResponse({ status: 200, type: Sales })
  sales(@CurrentUser() user: AuthUser, @Query() q: SalesQuery): Promise<Sales> {
    return this.orders.sales(user.id, q);
  }

  @Post('orders/:id/receipt-link')
  @HttpCode(200)
  @Throttle({ default: { limit: 60, ttl: HOUR } })
  @ApiOperation({ summary: 'A paid order’s receipt as a PDF, for its buyer or seller: a link the phone’s browser opens for 10 minutes (K6 P8)' })
  @ApiResponse({ status: 200, type: ReceiptLink })
  receiptLink(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReceiptLinkDto): Promise<ReceiptLink> {
    return this.receipts.link(user.id, id, dto.lang ?? 'en');
  }

  @Get('orders/:id/events')
  @ApiOperation({ summary: 'The timeline after a seq: how the app catches up after a reconnect (design §7.3)' })
  @ApiResponse({ status: 200, type: OrderEvents })
  events(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query() q: EventsQuery): Promise<OrderEvents> {
    return this.orders.events(user.id, id, q.after ?? 0, q.limit ?? 100);
  }

  @Get('orders/:id/handover-code')
  @ApiOperation({ summary: 'The buyer’s 4-digit handover code, until the order is delivered (design §9.4)' })
  @ApiResponse({ status: 200, type: HandoverCode })
  handoverCode(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<HandoverCode> {
    return this.orders.handoverCode(user.id, id);
  }

  @Post('orders/:id/bill/retry')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: HOUR } })
  @ApiOperation({ summary: 'Ask the gateway for the bill again when getting it ready failed' })
  @ApiResponse({ status: 200, type: Order })
  retryBill(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<Order> {
    return this.orders.retryBill(user.id, id);
  }

  @Post('orders/:id/cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'The buyer cancels an unpaid order: the stock is released at once' })
  @ApiResponse({ status: 200, type: Order })
  cancel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<Order> {
    return this.orders.cancelUnpaid(user.id, id);
  }

  @Post('orders/:id/ready')
  @HttpCode(200)
  @ApiOperation({ summary: 'The seller: a paid pick-up order is ready; the buyer is told' })
  @ApiResponse({ status: 200, type: Order })
  ready(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<Order> {
    return this.orders.markReady(user.id, id);
  }

  @Post('orders/:id/seller-cancel')
  @HttpCode(200)
  @ApiOperation({ summary: 'The seller cancels a paid order with a reason; the refund is owed to the buyer (design §10)' })
  @ApiResponse({ status: 200, type: Order })
  sellerCancel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto): Promise<Order> {
    return this.orders.sellerCancel(user.id, id, dto.reason);
  }

  @Post('orders/:id/received')
  @HttpCode(200)
  @ApiOperation({ summary: 'The buyer: I received it — the order completes' })
  @ApiResponse({ status: 200, type: Order })
  received(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<Order> {
    return this.orders.confirmReceived(user.id, id);
  }

  @Post('orders/:id/problem')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: HOUR } })
  @ApiOperation({ summary: 'The buyer reports a problem with a paid order; the seller and the portal see it' })
  @ApiResponse({ status: 200, type: Order })
  problem(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ProblemDto): Promise<Order> {
    return this.orders.raiseProblem(user.id, id, dto.details);
  }
}

/**
 * The receipt PDF behind a signed link (Receipts): opened by the phone's browser, so no token. Not in
 * the OpenAPI spec, like the payment callback and the share pages: no typed client calls it, and it
 * answers a PDF, not JSON.
 */
@ApiExcludeController()
@Controller('receipts')
export class ReceiptsController {
  constructor(private readonly receipts: Receipts) {}

  @Public()
  @Get(':token')
  @Throttle({ default: { limit: 60, ttl: HOUR } })
  async pdf(@Param('token') token: string, @Res() res: Response): Promise<void> {
    const found = token.length <= 600 ? await this.receipts.pdf(token) : null;
    res.setHeader('Cache-Control', 'private, no-store');
    if (!found) {
      res.status(404).type('text/plain; charset=utf-8')
        .send('This receipt link has expired. Open the order in Kidili and tap Download again.\n'
          + 'Kiungo hiki cha risiti kimeisha muda. Fungua oda kwenye Kidili na ubonyeze Pakua tena.\n');
      return;
    }
    res.status(200).type('application/pdf').setHeader('Content-Disposition', `attachment; filename="${found.filename}"`);
    res.send(found.file);
  }
}
