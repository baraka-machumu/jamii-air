// Request / response shapes for sellers (TRD §5.1, BR-SH-02/03, NFR-11; Kidili K6a, K6a.2).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Equals, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

export const SHOP_CATEGORIES = [
  'FASHION', 'BEAUTY', 'PHONES', 'ELECTRONICS', 'HOME', 'FOOD', 'CRAFTS', 'BOOKS', 'KIDS', 'SPORTS', 'HEALTH', 'OTHER',
] as const;
export const PAYOUT_NETWORKS = ['MPESA', 'MIXX', 'AIRTEL_MONEY'] as const;

const S = { nullable: true, type: String } as const;

/** Apply to sell, step one (K6a.2): sign in to your Lipa merchant account. */
export class MerchantCheckDto {
  @ApiProperty({ example: '30400227', description: 'Your Lipa merchant code' }) @Matches(/^[0-9]{3,20}$/) lipaCode!: string;
  @ApiProperty({ minLength: 1, maxLength: 100, description: 'Your Lipa password. Sent to Lipa once; never kept' })
  @IsString() @MinLength(1) @MaxLength(100) passphrase!: string;
}

/** What Kidili read from your Lipa merchant account: the form starts from it. */
export class MerchantCheck {
  @ApiProperty({ description: 'Send it with the application, before expiresAt. Opaque' }) merchantToken!: string;
  @ApiProperty() expiresAt!: string;
  @ApiProperty() lipaCode!: string;
  @ApiProperty({ ...S, description: 'The display name on Lipa: a suggested shop name' }) lipaName!: string | null;
  @ApiProperty({ ...S, description: 'The name on Lipa. When set, the application uses it and ignores legalName' }) legalName!: string | null;
  @ApiProperty({ ...S, description: 'Last four digits of the NIDA number on Lipa. When set, the application uses that number and ignores nidaNumber' })
  nidaLast4!: string | null;
  @ApiProperty({ ...S, description: 'The business city on Lipa: a suggested region' }) region!: string | null;
  @ApiProperty({ enum: PAYOUT_NETWORKS, nullable: true, description: 'Where Lipa pays out, when it is one Kidili pays to' })
  payoutNetwork!: string | null;
  @ApiProperty({ ...S, example: '+255712345678', description: 'A suggested payout number' }) payoutMsisdn!: string | null;
}

export class SellerApplicationDto {
  @ApiProperty({ description: 'From POST /sellers/merchant-check: the Lipa merchant account you signed in to' })
  @IsString() @MinLength(16) @MaxLength(2000) merchantToken!: string;
  @ApiProperty({ minLength: 2, maxLength: 60 }) @IsString() @MinLength(2) @MaxLength(60) shopName!: string;
  @ApiProperty({ enum: SHOP_CATEGORIES }) @IsIn(SHOP_CATEGORIES) category!: string;
  @ApiPropertyOptional({ maxLength: 300, description: 'What you sell' }) @IsOptional() @IsString() @MaxLength(300) about?: string;
  @ApiProperty({ minLength: 2, maxLength: 40, description: 'Your region, e.g. Dar es Salaam' }) @IsString() @MinLength(2) @MaxLength(40) region!: string;
  @ApiProperty({ enum: PAYOUT_NETWORKS }) @IsIn(PAYOUT_NETWORKS) payoutNetwork!: string;
  @ApiProperty({ example: '+255712345678', description: 'The mobile-money number payouts go to, in your own name' })
  @Matches(/^\+255[67][0-9]{8}$/) payoutMsisdn!: string;
  @ApiPropertyOptional({ minLength: 3, maxLength: 100, description: 'Your name as it is on your ID. Only when Lipa has none (MerchantCheck.legalName is null)' })
  @IsOptional() @IsString() @MinLength(3) @MaxLength(100) legalName?: string;
  @ApiPropertyOptional({ example: '19900101123450000123', description: 'Your 20-digit NIDA number, only when Lipa has none (MerchantCheck.nidaLast4 is null). Stored encrypted; never shown in the app (NFR-11)' })
  @IsOptional() @Matches(/^[0-9]{20}$/) nidaNumber?: string;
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
