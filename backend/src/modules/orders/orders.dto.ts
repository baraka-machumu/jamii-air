// Request / response shapes for the cart, checkout and orders (design §4–§6, §10; App Flow §16.8,
// §16.9; Kidili K6c). Money is whole shillings. Rules and refusals live in the procedures (Schema §30).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn, IsInt, IsLatitude, IsLongitude, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested,
} from 'class-validator';
import { ProductCover } from '../shops/shops.dto.js';
import { PageQuery } from '../users/users.dto.js';

const S = { nullable: true, type: String } as const;
const N = { nullable: true, type: Number } as const;
/** A calendar day, YYYY-MM-DD. */
export const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export const ORDER_STATUSES = ['AWAITING_PAYMENT', 'PAID', 'READY_FOR_PICKUP', 'SENT', 'DELIVERED', 'COMPLETED', 'CANCELLED', 'PROBLEM_RAISED', 'REFUNDED'] as const;
export const ORDER_FLAGS = ['REFUND_OWED', 'DOUBLE_PAID', 'HANDOVER_LOCKED'] as const;
export const DELIVERY_STATUSES = ['UNASSIGNED', 'ASSIGNED', 'COLLECTED', 'ON_THE_WAY', 'DELIVERED', 'FAILED'] as const;
export const LINE_FLAGS = ['NOT_ON_SALE', 'OUT_OF_STOCK', 'NOT_ENOUGH_STOCK', 'PRICE_CHANGED'] as const;

// ── Cart ──

export class CartItemDto {
  @ApiProperty({ minimum: 0, maximum: 99, description: '0 removes the line. Setting it again accepts a changed price' })
  @IsInt() @Min(0) @Max(99) quantity!: number;
}

export class ClearCartQuery {
  @ApiProperty({ description: 'Empty this shop’s group' }) @IsUUID() sellerId!: string;
}

export class CartLine {
  @ApiProperty() optionId!: string;
  @ApiProperty() productId!: string;
  @ApiProperty() name!: string;
  @ApiProperty() optionLabel!: string;
  @ApiProperty({ type: ProductCover, nullable: true }) cover!: ProductCover | null;
  @ApiProperty({ description: 'The price now' }) priceTzs!: number;
  @ApiProperty({ description: 'The price the buyer last saw' }) addedPriceTzs!: number;
  @ApiProperty() quantity!: number;
  @ApiProperty() stockLeft!: number;
  @ApiProperty({ enum: LINE_FLAGS, isArray: true, description: 'What changed since it was added; checkout waits until none' })
  flags!: string[];
}

export class CartShop {
  @ApiProperty() sellerId!: string;
  @ApiProperty() shopName!: string;
  @ApiProperty() username!: string;
  @ApiProperty(S) avatarUrl!: string | null;
  @ApiProperty({ description: 'Once per order' }) deliveryFeeTzs!: number;
  @ApiProperty({ description: 'The shop offers pick-up and every product here allows it' }) pickupAvailable!: boolean;
  @ApiProperty({ type: [CartLine] }) lines!: CartLine[];
  @ApiProperty({ description: 'Current prices; lines off sale or out of stock left out' }) itemsTzs!: number;
  @ApiProperty() lineCount!: number;
  @ApiProperty({ description: 'No line flagged and the shop can take payments' }) canCheckout!: boolean;
}

export class Cart {
  @ApiProperty({ type: [CartShop], description: 'Grouped by shop, the shop most recently added to first (P-1: checkout per shop)' })
  shops!: CartShop[];
  @ApiProperty() lineCount!: number;
}

export class CartItemState {
  @ApiProperty() optionId!: string;
  @ApiProperty() quantity!: number;
  @ApiProperty() lineCount!: number;
}

export class ClearedCart {
  @ApiProperty() removed!: number;
}

// ── Checkout ──

export class AddressDto {
  @ApiProperty({ minLength: 5, maxLength: 300, example: 'Mtaa wa Uhuru 12, Kariakoo' }) @IsString() @MinLength(5) @MaxLength(300) text!: string;
  @ApiPropertyOptional({ maxLength: 40 }) @IsOptional() @IsString() @MaxLength(40) region?: string;
  @ApiPropertyOptional({ maxLength: 200 }) @IsOptional() @IsString() @MaxLength(200) landmark?: string;
  @ApiPropertyOptional({ description: 'Delivery pin' }) @IsOptional() @IsNumber() @IsLatitude() lat?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @IsLongitude() lng?: number;
}

export class CheckoutDto {
  @ApiProperty() @IsUUID() sellerId!: string;
  @ApiProperty({ enum: ['DELIVERY', 'PICKUP'] }) @IsIn(['DELIVERY', 'PICKUP']) fulfilment!: 'DELIVERY' | 'PICKUP';
  @ApiPropertyOptional({ type: AddressDto, description: 'Required for DELIVERY' })
  @IsOptional() @ValidateNested() @Type(() => AddressDto) address?: AddressDto;
  @ApiProperty({ example: '0754 123 456', description: 'For the agent or shop to call; any usual way of writing a Tanzanian mobile number' })
  @IsString() @MaxLength(20) phone!: string;
  @ApiPropertyOptional({ maxLength: 300 }) @IsOptional() @IsString() @MaxLength(300) note?: string;
}

// ── Orders ──

export class OrderPerson {
  @ApiProperty() id!: string;
  @ApiProperty() username!: string;
  @ApiProperty(S) displayName!: string | null;
  @ApiProperty(S) avatarUrl!: string | null;
}

export class OrderShop {
  @ApiProperty() sellerId!: string;
  @ApiProperty() shopName!: string;
  @ApiPropertyOptional(S) region?: string | null;
  @ApiPropertyOptional(S) username?: string | null;
  @ApiPropertyOptional(S) avatarUrl?: string | null;
}

export class OrderItem {
  @ApiProperty(S) productId!: string | null;
  @ApiProperty(S) optionId!: string | null;
  @ApiProperty() name!: string;
  @ApiProperty() optionLabel!: string;
  @ApiProperty({ type: ProductCover, nullable: true }) cover!: ProductCover | null;
  @ApiProperty({ description: 'Frozen at checkout' }) priceTzs!: number;
  @ApiProperty() quantity!: number;
}

export class OrderAddress {
  @ApiProperty() text!: string;
  @ApiPropertyOptional(S) region?: string | null;
  @ApiPropertyOptional(S) landmark?: string | null;
  @ApiPropertyOptional(N) lat?: number | null;
  @ApiPropertyOptional(N) lng?: number | null;
}

export class OrderDelivery {
  @ApiProperty({ enum: DELIVERY_STATUSES }) status!: string;
  @ApiProperty({ type: OrderPerson, nullable: true }) agent!: OrderPerson | null;
  @ApiProperty({ description: 'The seller delivers it themselves' }) agentIsSeller!: boolean;
  @ApiProperty(S) assignedAt!: string | null;
  @ApiProperty(S) collectedAt!: string | null;
  @ApiProperty(S) startedAt!: string | null;
  @ApiProperty(S) deliveredAt!: string | null;
  @ApiProperty(S) failedAt!: string | null;
  @ApiProperty(S) failReason!: string | null;
}

export class OrderBill {
  @ApiProperty({ enum: ['PENDING', 'ISSUED', 'PAID', 'FAILED', 'CANCELLED'], description: 'PENDING: "Getting your payment ready…"' }) status!: string;
  @ApiProperty({ example: 'KDL-2051' }) reference!: string;
  @ApiProperty({ ...S, description: 'Scan to pay with any banking or wallet app (P-2)' }) qrPayload!: string | null;
  @ApiProperty() amountTzs!: number;
}

export class Order {
  @ApiProperty() id!: string;
  @ApiProperty({ description: 'Shown as #2051' }) number!: number;
  @ApiProperty({ enum: ['BUYER', 'SELLER', 'AGENT'] }) myRole!: string;
  @ApiProperty({ enum: ORDER_STATUSES }) status!: string;
  @ApiProperty({ enum: ['DELIVERY', 'PICKUP'] }) fulfilment!: string;
  @ApiProperty({ enum: ORDER_FLAGS, isArray: true }) flags!: string[];
  @ApiProperty() itemsTzs!: number;
  @ApiProperty() deliveryTzs!: number;
  @ApiProperty() totalTzs!: number;
  @ApiProperty({ type: OrderAddress, nullable: true }) address!: OrderAddress | null;
  @ApiProperty(S) phone!: string | null;
  @ApiProperty(S) note!: string | null;
  @ApiProperty(S) paymentDueAt!: string | null;
  @ApiProperty(S) paidAt!: string | null;
  @ApiProperty(S) readyAt!: string | null;
  @ApiProperty(S) sentAt!: string | null;
  @ApiProperty(S) deliveredAt!: string | null;
  @ApiProperty(S) completedAt!: string | null;
  @ApiProperty(S) cancelledAt!: string | null;
  @ApiProperty({ ...S, enum: ['BUYER', 'SELLER', 'AGENT', 'SYSTEM', 'ADMIN'] }) cancelledBy!: string | null;
  @ApiProperty(S) cancelReason!: string | null;
  @ApiProperty(S) problemAt!: string | null;
  @ApiProperty(S) problemDetails!: string | null;
  @ApiProperty(S) refundedAt!: string | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty({ type: [OrderItem] }) items!: OrderItem[];
  @ApiProperty({ type: OrderShop, nullable: true }) shop!: OrderShop | null;
  @ApiProperty({ type: OrderPerson, nullable: true }) buyer!: OrderPerson | null;
  @ApiProperty({ type: OrderDelivery, nullable: true }) delivery!: OrderDelivery | null;
  @ApiProperty({ type: OrderBill, nullable: true, description: 'The buyer only' }) bill!: OrderBill | null;
  @ApiProperty({ description: 'The buyer can show the handover code (GET /orders/:id/handover-code)' }) handoverAvailable!: boolean;
  @ApiProperty({ ...N, description: 'The newest event: listen from here, catch up with GET /orders/:id/events?after=' }) lastSeq!: number | null;
}

export class OrderFirstItem {
  @ApiProperty() name!: string;
  @ApiProperty() optionLabel!: string;
  @ApiProperty({ type: ProductCover, nullable: true }) cover!: ProductCover | null;
  @ApiProperty() quantity!: number;
}

export class OrderCard {
  @ApiProperty() id!: string;
  @ApiProperty() number!: number;
  @ApiProperty({ enum: ORDER_STATUSES }) status!: string;
  @ApiProperty({ enum: ['DELIVERY', 'PICKUP'] }) fulfilment!: string;
  @ApiProperty({ enum: ORDER_FLAGS, isArray: true }) flags!: string[];
  @ApiProperty() totalTzs!: number;
  @ApiProperty() itemCount!: number;
  @ApiProperty({ type: OrderFirstItem, nullable: true }) firstItem!: OrderFirstItem | null;
  @ApiProperty({ type: OrderShop, nullable: true }) shop!: OrderShop | null;
  @ApiProperty({ type: OrderPerson, nullable: true, description: 'The seller’s list only' }) buyer!: OrderPerson | null;
  @ApiProperty({ ...S, enum: DELIVERY_STATUSES }) deliveryStatus!: string | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty(S) paidAt!: string | null;
  @ApiProperty({ ...S, description: 'The channel of the payment that paid it, e.g. MIXX' }) paidChannel!: string | null;
  @ApiProperty({ ...S, example: 'Mixx by Yas' }) paidChannelName!: string | null;
}

export class OrderPage {
  @ApiProperty({ type: [OrderCard] }) items!: OrderCard[];
  @ApiProperty(S) nextCursor!: string | null;
}

export class OrdersQuery extends PageQuery {
  @ApiProperty({ enum: ['buyer', 'seller'], description: 'My orders, or My shop → Orders' }) @IsIn(['buyer', 'seller']) role!: 'buyer' | 'seller';
  @ApiPropertyOptional({ description: `Comma-separated: ${ORDER_STATUSES.join(', ')}` })
  @IsOptional() @IsString() @MaxLength(200) status?: string;
  @ApiPropertyOptional({ example: '2026-12-01', description: 'Only orders placed on or after this day (Tanzania time)' })
  @IsOptional() @Matches(DAY) from?: string;
  @ApiPropertyOptional({ example: '2026-12-02', description: 'Only orders placed on or before this day (Tanzania time)' })
  @IsOptional() @Matches(DAY) to?: string;
}

export class OrderEvent {
  @ApiProperty({ description: 'Increasing per order' }) seq!: number;
  @ApiProperty({ enum: ['ORDER', 'PAYMENT', 'DELIVERY'] }) kind!: string;
  @ApiProperty() status!: string;
  @ApiProperty({ enum: ['BUYER', 'SELLER', 'AGENT', 'SYSTEM', 'ADMIN'] }) actor!: string;
  @ApiProperty(S) note!: string | null;
  @ApiProperty({ type: 'object', nullable: true, additionalProperties: true }) data!: Record<string, unknown> | null;
  @ApiProperty() at!: string;
}

export class OrderEvents {
  @ApiProperty({ type: [OrderEvent] }) items!: OrderEvent[];
}

export class EventsQuery {
  @ApiPropertyOptional({ default: 0, description: 'The last seq the app has' })
  @IsOptional() @Transform(({ value }) => Number(value)) @IsInt() @Min(0) after?: number;
  @ApiPropertyOptional({ minimum: 1, maximum: 200, default: 100 })
  @IsOptional() @Transform(({ value }) => Number(value)) @IsInt() @Min(1) @Max(200) limit?: number;
}

export class ReasonDto {
  @ApiProperty({ minLength: 3, maxLength: 500, description: 'The buyer reads it' }) @IsString() @MinLength(3) @MaxLength(500) reason!: string;
}

export class ProblemDto {
  @ApiProperty({ minLength: 3, maxLength: 1000 }) @IsString() @MinLength(3) @MaxLength(1000) details!: string;
}

export class HandoverCode {
  @ApiProperty({ ...S, example: '4821', description: 'Give it to the agent (or the shop at pick-up) when you have the parcel' }) code!: string | null;
  @ApiProperty({ description: 'Five wrong codes were typed; the shop must unlock it' }) locked!: boolean;
}

// ── Receipts and the seller's sales (K6 P8) ──

export class ReceiptLinkDto {
  @ApiPropertyOptional({ enum: ['en', 'sw'], default: 'en', description: 'The receipt’s language' })
  @IsOptional() @IsIn(['en', 'sw']) lang?: 'en' | 'sw';
}

export class ReceiptLink {
  @ApiProperty({ example: '/api/v1/receipts/eyJv….abc', description: 'Open it (after the API’s base URL) in a browser: the PDF downloads. No token needed' })
  path!: string;
  @ApiProperty({ description: 'The link stops working then (10 minutes)' }) expiresAt!: string;
}

export class SalesQuery {
  @ApiProperty({ example: '2026-11-03', description: 'First day, Tanzania time' }) @Matches(DAY) from!: string;
  @ApiProperty({ example: '2026-12-02', description: 'Last day, included; at most 93 days in all' }) @Matches(DAY) to!: string;
}

export class SalesFigures {
  @ApiProperty({ description: 'Orders placed (unpaid ones too)' }) ordersPlaced!: number;
  @ApiProperty({ description: 'Orders whose payment came' }) ordersPaid!: number;
  @ApiProperty({ description: 'Payments received (a second payment of a paid-twice order counts)' }) payments!: number;
  @ApiProperty({ description: 'Money received into the shop’s Lipa account, TSh' }) receivedTzs!: number;
  @ApiProperty() ordersCancelled!: number;
  @ApiProperty({ description: 'Delivered or collected' }) ordersDelivered!: number;
}

export class SalesDay extends SalesFigures {
  @ApiProperty({ example: '2026-12-02' }) day!: string;
}

export class Sales {
  @ApiProperty() from!: string;
  @ApiProperty() to!: string;
  @ApiProperty({ type: SalesFigures, description: 'The whole range' }) totals!: SalesFigures;
  @ApiProperty({ type: [SalesDay], description: 'Every day in the range, newest first' }) days!: SalesDay[];
}
