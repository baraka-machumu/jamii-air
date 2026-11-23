// The portal's Shops → Orders and Payments (design §14; security doc SP-19): queries, actions and the
// response shapes AdminService.toPortal makes of the procedures' rows (camelCase, ISO dates).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PageQuery } from '../users/users.dto.js';
import { ORDER_FLAGS, ORDER_STATUSES } from '../orders/orders.dto.js';
import { ATTEMPT_STATUSES } from '../payments/payments.dto.js';
import { NoteDto } from './admin.dto.js';

const S = { type: String, nullable: true } as const;
const N = { type: Number, nullable: true } as const;
const RESULT_PROCESSING = ['APPLIED', 'NO_CHANGE', 'HELD', 'UNMATCHED'] as const;

export class AdminOrdersQuery extends PageQuery {
  @ApiPropertyOptional({ enum: ORDER_STATUSES }) @IsOptional() @IsIn(ORDER_STATUSES) status?: string;
  @ApiPropertyOptional({ enum: ORDER_FLAGS }) @IsOptional() @IsIn(ORDER_FLAGS) flag?: string;
  @ApiPropertyOptional({ description: 'Order number, buyer or seller username, or shop name' }) @IsOptional() @IsString() @MaxLength(100) q?: string;
}

export class AdminPaymentsQuery extends PageQuery {
  @ApiPropertyOptional({ enum: ATTEMPT_STATUSES, description: 'HELD: waiting for review' }) @IsOptional() @IsIn(ATTEMPT_STATUSES) status?: string;
  @ApiPropertyOptional({ enum: ORDER_FLAGS, description: 'DOUBLE_PAID, REFUND_OWED: the order’s flag' }) @IsOptional() @IsIn(ORDER_FLAGS) flag?: string;
}

export class AdminPaymentResultsQuery extends PageQuery {
  @ApiPropertyOptional({ enum: RESULT_PROCESSING, description: 'UNMATCHED: callbacks for no bill of ours' })
  @IsOptional() @IsIn(RESULT_PROCESSING) processing?: string;
}

export class ResolvePaymentDto extends NoteDto {
  @ApiProperty({ description: 'true: the gateway’s record shows the money arrived as it should — settle it; false: fail it' })
  @IsBoolean() succeeded!: boolean;
}

export class DecideProblemDto extends NoteDto {
  @ApiProperty({ description: 'true: the seller refunded the buyer (REFUNDED); false: closed without a refund (COMPLETED)' })
  @IsBoolean() refunded!: boolean;
}

export class AdminOrderItem {
  @ApiProperty() orderId!: string;
  @ApiProperty() number!: number;
  @ApiProperty({ enum: ORDER_STATUSES }) status!: string;
  @ApiProperty() fulfilment!: string;
  @ApiProperty({ enum: ORDER_FLAGS, isArray: true }) flags!: string[];
  @ApiProperty() totalTzs!: number;
  @ApiProperty() itemCount!: number;
  @ApiProperty(S) buyerId!: string | null;
  @ApiProperty(S) buyerUsername!: string | null;
  @ApiProperty(S) sellerId!: string | null;
  @ApiProperty(S) sellerUsername!: string | null;
  @ApiProperty(S) shopName!: string | null;
  @ApiProperty(S) billStatus!: string | null;
  @ApiProperty(S) deliveryStatus!: string | null;
  @ApiProperty() createdAt!: string;
}

export class AdminOrderPage {
  @ApiProperty({ type: [AdminOrderItem] }) items!: AdminOrderItem[];
  @ApiProperty(S) nextCursor!: string | null;
}

export class AdminOrder {
  @ApiProperty() orderId!: string;
  @ApiProperty() number!: number;
  @ApiProperty({ enum: ORDER_STATUSES }) status!: string;
  @ApiProperty() fulfilment!: string;
  @ApiProperty({ enum: ORDER_FLAGS, isArray: true }) flags!: string[];
  @ApiProperty() itemsTzs!: number;
  @ApiProperty() deliveryTzs!: number;
  @ApiProperty() totalTzs!: number;
  @ApiProperty({ type: 'object', nullable: true, additionalProperties: true }) address!: object | null;
  @ApiProperty(S) phone!: string | null;
  @ApiProperty(S) note!: string | null;
  @ApiProperty(S) paymentDueAt!: string | null;
  @ApiProperty(S) paidAt!: string | null;
  @ApiProperty(S) deliveredAt!: string | null;
  @ApiProperty(S) completedAt!: string | null;
  @ApiProperty(S) cancelledAt!: string | null;
  @ApiProperty(S) cancelledBy!: string | null;
  @ApiProperty(S) cancelReason!: string | null;
  @ApiProperty(S) problemAt!: string | null;
  @ApiProperty(S) problemDetails!: string | null;
  @ApiProperty(S) refundedAt!: string | null;
  @ApiProperty() handoverTries!: number;
  @ApiProperty() createdAt!: string;
  @ApiProperty({ type: [Object] }) items!: object[];
  @ApiProperty({ type: 'object', nullable: true, additionalProperties: true }) buyer!: object | null;
  @ApiProperty({ type: 'object', nullable: true, additionalProperties: true }) seller!: object | null;
  @ApiProperty({ type: [Object], description: 'The timeline, with admin notes' }) events!: object[];
  @ApiProperty({ type: 'object', nullable: true, additionalProperties: true, description: 'With the masked gateway request and answer' }) bill!: object | null;
  @ApiProperty({ type: [Object], description: 'Payment attempts, with the masked gateway request and answer' }) attempts!: object[];
  @ApiProperty({ type: [Object], description: 'Callbacks and status answers for this order’s bill' }) results!: object[];
  @ApiProperty({ type: 'object', nullable: true, additionalProperties: true }) delivery!: object | null;
  @ApiProperty({ type: [Object], description: 'Admin actions on this order' }) history!: object[];
  @ApiProperty({ description: 'Location points kept; viewing them is audited and only after a problem is raised' }) locationPoints!: number;
}

export class AdminOrderLocation {
  @ApiProperty() at!: string;
  @ApiProperty() lat!: number;
  @ApiProperty() lng!: number;
  @ApiProperty() accuracyM!: number;
}

export class AdminOrderLocations {
  @ApiProperty({ type: [AdminOrderLocation] }) items!: AdminOrderLocation[];
}

export class AdminPaymentItem {
  @ApiProperty() attemptId!: string;
  @ApiProperty() orderId!: string;
  @ApiProperty() orderNumber!: number;
  @ApiProperty({ enum: ORDER_STATUSES }) orderStatus!: string;
  @ApiProperty({ enum: ORDER_FLAGS, isArray: true }) flags!: string[];
  @ApiProperty() channel!: string;
  @ApiProperty({ enum: ATTEMPT_STATUSES }) status!: string;
  @ApiProperty(N) amountTzs!: number | null;
  @ApiProperty() billAmountTzs!: number;
  @ApiProperty({ ...S, description: 'Why it was held: AMOUNT_MISMATCH, MERCHANT_MISMATCH, AMOUNT_MISSING, MERCHANT_MISSING' }) heldReason!: string | null;
  @ApiProperty(S) gatewayMessage!: string | null;
  @ApiProperty(S) buyerUsername!: string | null;
  @ApiProperty(S) shopName!: string | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty(S) settledAt!: string | null;
}

export class AdminPaymentPage {
  @ApiProperty({ type: [AdminPaymentItem] }) items!: AdminPaymentItem[];
  @ApiProperty(S) nextCursor!: string | null;
}

export class AdminPaymentResultItem {
  @ApiProperty() resultId!: string;
  @ApiProperty({ enum: ['CALLBACK', 'STATUS_QUERY'] }) source!: string;
  @ApiProperty() reference!: string;
  @ApiProperty(S) billReference!: string | null;
  @ApiProperty(S) orderId!: string | null;
  @ApiProperty(N) orderNumber!: number | null;
  @ApiProperty(S) attemptId!: string | null;
  @ApiProperty({ enum: ['SUCCESS', 'FAILED', 'PENDING'] }) outcome!: string;
  @ApiProperty(N) amountTzs!: number | null;
  @ApiProperty(S) merchantCode!: string | null;
  @ApiProperty(S) resultCode!: string | null;
  @ApiProperty(S) resultMessage!: string | null;
  @ApiProperty({ enum: RESULT_PROCESSING }) processing!: string;
  @ApiProperty(S) reason!: string | null;
  @ApiProperty(S) sourceIp!: string | null;
  @ApiProperty() receivedAt!: string;
}

export class AdminPaymentResultPage {
  @ApiProperty({ type: [AdminPaymentResultItem] }) items!: AdminPaymentResultItem[];
  @ApiProperty(S) nextCursor!: string | null;
}

export class AdminOrderChange {
  @ApiProperty() orderId!: string;
  @ApiProperty({ ...S, enum: ORDER_STATUSES }) status!: string | null;
  @ApiProperty({ enum: ORDER_FLAGS, isArray: true }) flags!: string[];
}

export class AdminPaymentResolution {
  @ApiProperty() attemptId!: string;
  @ApiProperty({ enum: ATTEMPT_STATUSES }) status!: string;
  @ApiProperty() orderId!: string;
  @ApiProperty({ ...S, enum: ORDER_STATUSES }) orderStatus!: string | null;
  @ApiProperty({ enum: ORDER_FLAGS, isArray: true }) flags!: string[];
}
