// Request / response shapes for paying an order (design §5.3; integration §5; Kidili K6d).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PAYMENT_CHANNELS } from '../../config/app-config.js';

const S = { nullable: true, type: String } as const;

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
