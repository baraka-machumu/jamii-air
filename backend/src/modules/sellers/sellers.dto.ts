// Request / response shapes for sellers (TRD §5.1, BR-SH-02/03, NFR-11; Kidili K6a).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Equals, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

export const SHOP_CATEGORIES = [
  'FASHION', 'BEAUTY', 'PHONES', 'ELECTRONICS', 'HOME', 'FOOD', 'CRAFTS', 'BOOKS', 'KIDS', 'SPORTS', 'HEALTH', 'OTHER',
] as const;
export const PAYOUT_NETWORKS = ['MPESA', 'MIXX', 'AIRTEL_MONEY'] as const;

const S = { nullable: true, type: String } as const;

export class SellerApplicationDto {
  @ApiProperty({ minLength: 2, maxLength: 60 }) @IsString() @MinLength(2) @MaxLength(60) shopName!: string;
  @ApiProperty({ enum: SHOP_CATEGORIES }) @IsIn(SHOP_CATEGORIES) category!: string;
  @ApiPropertyOptional({ maxLength: 300, description: 'What you sell' }) @IsOptional() @IsString() @MaxLength(300) about?: string;
  @ApiProperty({ minLength: 2, maxLength: 40, description: 'Your region, e.g. Dar es Salaam' }) @IsString() @MinLength(2) @MaxLength(40) region!: string;
  @ApiProperty({ enum: PAYOUT_NETWORKS }) @IsIn(PAYOUT_NETWORKS) payoutNetwork!: string;
  @ApiProperty({ example: '+255712345678', description: 'The mobile-money number payouts go to, in your own name' })
  @Matches(/^\+255[67][0-9]{8}$/) payoutMsisdn!: string;
  @ApiProperty({ minLength: 3, maxLength: 100, description: 'Your name as it is on your ID' }) @IsString() @MinLength(3) @MaxLength(100) legalName!: string;
  @ApiProperty({ example: '19900101123450000123', description: 'Your 20-digit NIDA number. Stored encrypted; never shown in the app (NFR-11)' })
  @Matches(/^[0-9]{20}$/) nidaNumber!: string;
  @ApiProperty({ description: 'An upload with purpose SELLER_ID: a photo of your ID' }) @IsUUID() idMediaId!: string;
  @ApiProperty({ description: 'You accept the seller rules' }) @IsBoolean() @Equals(true) rulesAccepted!: boolean;
}

export class SellerApplicationState {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['PENDING', 'APPROVED', 'REJECTED'] }) status!: string;
  @ApiProperty() shopName!: string;
  @ApiProperty({ ...S, description: 'A rejection’s reason' }) reason!: string | null;
  @ApiProperty() appliedAt!: string;
  @ApiProperty(S) reviewedAt!: string | null;
}

export class MyShop {
  @ApiProperty() shopName!: string;
  @ApiProperty({ enum: SHOP_CATEGORIES }) category!: string;
  @ApiProperty() region!: string;
  @ApiProperty({ enum: PAYOUT_NETWORKS }) payoutNetwork!: string;
  @ApiProperty() payoutMsisdn!: string;
  @ApiProperty({ description: 'One fee per shop order, in TSh (Q-K5)' }) deliveryFeeTzs!: number;
  @ApiProperty() offersPickup!: boolean;
  @ApiProperty() approvedAt!: string;
  @ApiProperty({ description: 'Suspended by Kidili: your products are hidden' }) suspended!: boolean;
  @ApiProperty({ ...S, description: 'Why it was suspended' }) suspendedReason!: string | null;
}

/** Where you stand as a seller (App Flow §16.9). */
export class MySeller {
  @ApiProperty() isSeller!: boolean;
  @ApiProperty({ type: MyShop, nullable: true }) shop!: MyShop | null;
  @ApiProperty({ type: SellerApplicationState, nullable: true, description: 'Your latest application' }) application!: SellerApplicationState | null;
}

export class SellerSettingsDto {
  @ApiPropertyOptional({ minimum: 0, maximum: 1000000, description: 'One delivery fee per shop order, in TSh' })
  @IsOptional() @IsInt() @Min(0) @Max(1000000) deliveryFeeTzs?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() offersPickup?: boolean;
}

export class SellerSettings {
  @ApiProperty() deliveryFeeTzs!: number;
  @ApiProperty() offersPickup!: boolean;
}
