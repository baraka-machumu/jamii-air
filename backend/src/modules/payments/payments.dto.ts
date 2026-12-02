// Request / response shapes for paying an order (design §5.3; integration §5; Kidili K6d).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PAYMENT_CHANNELS } from '../../config/app-config.js';
import { ORDER_FLAGS, ORDER_STATUSES, OrderPerson, OrderShop } from '../orders/orders.dto.js';
import { PageQuery } from '../users/users.dto.js';

const S = { nullable: true, type: String } as const;

/** How each channel is named to people (the app, receipts). */
export const CHANNEL_NAMES: Record<string, string> = {
  MPESA: 'M-Pesa', MIXX: 'Mixx by Yas', AIRTEL: 'Airtel Money', HALOPESA: 'HaloPesa', AZAMPESA: 'Azam Pesa', TPESA: 'T-Pesa',
  JAMII_WALLET: 'Jamii Wallet', CARD: 'Visa / Mastercard', QR: 'Scan to pay',
};

export const ATTEMPT_STATUSES = ['CREATED', 'SENT', 'PENDING_CONFIRMATION', 'SUCCEEDED', 'FAILED', 'EXPIRED', 'SUPERSEDED', 'HELD'] as const;

export class PaymentChannel {
  @ApiProperty({ enum: PAYMENT_CHANNELS }) code!: string;
  @ApiProperty({ example: 'M-Pesa' }) name!: string;
  @ApiProperty({ enum: ['PUSH', 'CARD', 'QR'], description: 'PUSH: a PIN prompt on the phone; CARD: the card page; QR: scan to pay' }) kind!: string;
}

export class PaymentChannels {
  @ApiProperty({ type: [PaymentChannel] }) channels!: PaymentChannel[];
  @ApiProperty({ description: 'Payments go to a stand-in, not the real gateway (local and UAT): show a test notice' }) testMode!: boolean;
}

export class StartPaymentDto {
  @ApiProperty({ enum: PAYMENT_CHANNELS }) @IsIn(PAYMENT_CHANNELS) channel!: string;
  @ApiPropertyOptional({ example: '0754 123 456', description: 'For a push: the number to prompt (default: the order’s phone)' })
  @IsOptional() @IsString() @MaxLength(20) msisdn?: string;
}

export class PaymentsQuery extends PageQuery {
  @ApiProperty({ enum: ['buyer', 'seller'], description: 'My payments, or the money my shop received' })
  @IsIn(['buyer', 'seller']) role!: 'buyer' | 'seller';
  @ApiPropertyOptional({ description: `Comma-separated: ${ATTEMPT_STATUSES.join(', ')}` })
  @IsOptional() @IsString() @MaxLength(200) status?: string;
  @ApiPropertyOptional({ description: 'Only this order’s payments' }) @IsOptional() @IsUUID() orderId?: string;
}

export class PaymentCard {
  @ApiProperty() id!: string;
  @ApiProperty() orderId!: string;
  @ApiProperty() orderNumber!: number;
  @ApiProperty({ enum: ORDER_STATUSES }) orderStatus!: string;
  @ApiProperty({ enum: ORDER_FLAGS, isArray: true }) flags!: string[];
  @ApiProperty({ enum: PAYMENT_CHANNELS }) channel!: string;
  @ApiProperty({ example: 'Mixx by Yas' }) channelName!: string;
  @ApiProperty({ enum: ['PUSH', 'CARD', 'QR'] }) kind!: string;
  @ApiProperty({ enum: ATTEMPT_STATUSES }) status!: string;
  @ApiProperty({ ...S, description: 'The number prompted; the buyer only' }) msisdn!: string | null;
  @ApiProperty({ description: 'What the gateway reported, else the bill’s amount' }) amountTzs!: number;
  @ApiProperty({ ...S, description: 'The gateway’s words; the buyer only' }) message!: string | null;
  @ApiProperty({ example: 'KDL-1001' }) billReference!: string;
  @ApiProperty({ ...S, description: 'The gateway’s payment reference, once paid' }) receipt!: string | null;
  @ApiProperty({ type: OrderShop, nullable: true }) shop!: OrderShop | null;
  @ApiProperty({ type: OrderPerson, nullable: true, description: 'The seller’s list only' }) buyer!: OrderPerson | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty(S) sentAt!: string | null;
  @ApiProperty(S) expiresAt!: string | null;
  @ApiProperty(S) settledAt!: string | null;
}

export class PaymentPage {
  @ApiProperty({ type: [PaymentCard] }) items!: PaymentCard[];
  @ApiProperty(S) nextCursor!: string | null;
}

export class Payment {
  @ApiProperty() id!: string;
  @ApiProperty() orderId!: string;
  @ApiProperty() orderNumber!: number;
  @ApiProperty() orderStatus!: string;
  @ApiProperty({ enum: PAYMENT_CHANNELS }) channel!: string;
  @ApiProperty({
    enum: ATTEMPT_STATUSES,
    description: 'SENT: "Check your phone" (push) or the card page is open; PENDING_CONFIRMATION: the network is still deciding; '
      + 'SUCCEEDED: paid; FAILED / EXPIRED: "Didn’t go through" (send again or change); SUPERSEDED: a newer attempt replaced it; '
      + 'HELD: the payment needs a check by Kidili',
  }) status!: string;
  @ApiProperty(S) msisdn!: string | null;
  @ApiProperty() amountTzs!: number;
  @ApiProperty({ ...S, description: 'The gateway’s words when it refused, e.g. "Invalid MSISDN format"' }) message!: string | null;
  @ApiProperty({ ...S, description: 'QR: what to show' }) qrPayload!: string | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty(S) sentAt!: string | null;
  @ApiProperty({ ...S, description: 'Push: the countdown ends here' }) expiresAt!: string | null;
  @ApiProperty(S) settledAt!: string | null;
  @ApiProperty({ ...S, description: 'CARD, when just started: open this in the phone’s browser' }) redirectUrl!: string | null;
}
