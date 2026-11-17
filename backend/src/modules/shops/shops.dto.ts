// Request / response shapes for the catalogue (TRD §5.1, BR-SH-01, 04, 05; Kidili K6b).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength,
  ValidateIf, ValidateNested,
} from 'class-validator';
import { PageQuery } from '../users/users.dto.js';
import { SHOP_CATEGORIES } from '../sellers/sellers.dto.js';

const S = { nullable: true, type: String } as const;

export class ProductOptionDto {
  @ApiPropertyOptional({ description: 'An option the product already has (Edit product); leave out for a new one' })
  @IsOptional() @IsUUID()
  id?: string;

  @ApiProperty({ ...S, maxLength: 40, description: 'e.g. "Terracotta". null for a product without choices (then the only option)' })
  @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(40)
  label!: string | null;

  @ApiProperty({ minimum: 0, maximum: 100000 })
  @IsInt() @Min(0) @Max(100000)
  stock!: number;
}

/** New product and Edit product send the whole product (App Flow §16.9 step 2). */
export class ProductDto {
  @ApiProperty({ minLength: 2, maxLength: 80 }) @IsString() @MinLength(2) @MaxLength(80) name!: string;
  @ApiProperty({ enum: SHOP_CATEGORIES }) @IsIn(SHOP_CATEGORIES) category!: string;
  @ApiPropertyOptional({ ...S, maxLength: 2000 }) @ValidateIf((_, v) => v !== null) @IsOptional() @IsString() @MaxLength(2000)
  description?: string | null;
  @ApiProperty({ minimum: 100, maximum: 100000000, description: 'Whole Tanzanian shillings (BR-SH-16)' })
  @IsInt() @Min(100) @Max(100000000)
  priceTzs!: number;
  @ApiProperty({ description: 'Buyers may pick it up, when the shop offers pick-up' }) @IsBoolean() pickupAllowed!: boolean;
  @ApiProperty({ type: [String], minItems: 1, maxItems: 10, description: 'Uploads with purpose PRODUCT, in order; on an edit, the photos to keep and new ones' })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @IsUUID('all', { each: true })
  mediaIds!: string[];
  @ApiProperty({ type: [ProductOptionDto], minItems: 1, maxItems: 20, description: 'One with label null, or 1–20 named options' })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => ProductOptionDto)
  options!: ProductOptionDto[];
}

export class ShopProductsQuery extends PageQuery {
  @ApiPropertyOptional({ description: 'Only this seller’s products (their Shop tab)' }) @IsOptional() @IsUUID() sellerId?: string;
  @ApiPropertyOptional({ enum: SHOP_CATEGORIES }) @IsOptional() @IsIn(SHOP_CATEGORIES) category?: string;
  @ApiPropertyOptional({ description: 'In the product’s or the shop’s name' }) @IsOptional() @IsString() @MaxLength(100) q?: string;
}

export class ProductPhoto {
  @ApiProperty() id!: string;
  @ApiProperty({ description: 'The seller sees every photo with its state; a buyer only READY ones' }) status!: string;
  @ApiProperty(S) blurhash!: string | null;
  @ApiProperty({ ...S, description: 'The large image (≤ 1080 wide); null until processed' }) url!: string | null;
  @ApiProperty({ ...S, description: '320 × 320' }) thumbUrl!: string | null;
  @ApiProperty({ nullable: true, type: Number }) width!: number | null;
  @ApiProperty({ nullable: true, type: Number }) height!: number | null;
}

export class ProductCover {
  @ApiProperty(S) url!: string | null;
  @ApiProperty(S) thumbUrl!: string | null;
  @ApiProperty(S) blurhash!: string | null;
  @ApiProperty({ nullable: true, type: Number }) width!: number | null;
  @ApiProperty({ nullable: true, type: Number }) height!: number | null;
}

export class ProductOption {
  @ApiProperty() id!: string;
  @ApiProperty(S) label!: string | null;
  @ApiProperty({ description: 'What a buyer can still take' }) stock!: number;
}

/** A card in Shops and on a seller's Shop tab (App Flow §16.8 step 1). */
export class ShopProduct {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: SHOP_CATEGORIES }) category!: string;
  @ApiProperty() priceTzs!: number;
  @ApiProperty({ type: ProductCover }) cover!: ProductCover;
  @ApiProperty() inStock!: boolean;
  @ApiProperty() sellerId!: string;
  @ApiProperty() sellerUsername!: string;
  @ApiProperty() shopName!: string;
  @ApiProperty() createdAt!: string;
}

export class ShopProductPage {
  @ApiProperty({ type: [ShopProduct] }) items!: ShopProduct[];
  @ApiProperty(S) nextCursor!: string | null;
}

/** A row in My shop → Products (App Flow §16.9 step 3). */
export class MyProduct {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: SHOP_CATEGORIES }) category!: string;
  @ApiProperty() priceTzs!: number;
  @ApiProperty({ enum: ['ACTIVE', 'PAUSED'] }) status!: string;
  @ApiProperty({ ...S, description: 'Kidili hid it, and why (BR-SH-15)' }) hiddenReason!: string | null;
  @ApiProperty({ type: ProductCover, nullable: true, description: 'Null while no photo is ready' }) cover!: ProductCover | null;
  @ApiProperty() photosProcessing!: number;
  @ApiProperty() stockTotal!: number;
  @ApiProperty({ description: 'Named options; 0 for a product without choices' }) optionCount!: number;
  @ApiProperty() createdAt!: string;
}

export class MyProductPage {
  @ApiProperty({ type: [MyProduct] }) items!: MyProduct[];
  @ApiProperty(S) nextCursor!: string | null;
}

export class ProductSeller {
  @ApiProperty() id!: string;
  @ApiProperty() username!: string;
  @ApiProperty(S) displayName!: string | null;
  @ApiProperty(S) avatarUrl!: string | null;
  @ApiProperty() isVerified!: boolean;
  @ApiProperty() shopName!: string;
  @ApiProperty() region!: string;
  @ApiProperty({ description: 'One fee per shop order, however many items (Q-K5)' }) deliveryFeeTzs!: number;
}

/** The product page, and Edit product for the seller (App Flow §16.8 step 2, §16.9 step 3). */
export class Product {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: SHOP_CATEGORIES }) category!: string;
  @ApiProperty(S) description!: string | null;
  @ApiProperty() priceTzs!: number;
  @ApiProperty({ description: 'The seller allows pick-up for this product' }) pickupAllowed!: boolean;
  @ApiProperty({ description: 'Pick-up is possible: the product allows it and the shop offers it' }) pickupAvailable!: boolean;
  @ApiProperty({ enum: ['ACTIVE', 'PAUSED'] }) status!: string;
  @ApiProperty({ ...S, description: 'The seller only: why Kidili hid it' }) hiddenReason!: string | null;
  @ApiProperty() isMine!: boolean;
  @ApiProperty({ description: 'The seller only: Kidili has suspended the shop' }) shopSuspended!: boolean;
  @ApiProperty({ type: [ProductPhoto] }) photos!: ProductPhoto[];
  @ApiProperty({ type: [ProductOption] }) options!: ProductOption[];
  @ApiProperty({ type: ProductSeller }) seller!: ProductSeller;
  @ApiProperty() createdAt!: string;
  @ApiProperty() updatedAt!: string;
}

export class ProductState {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['ACTIVE', 'PAUSED'] }) status!: string;
}

/** A seller's shop card on their profile (App Flow §16.9 step 5, §16.10). */
export class Shop {
  @ApiProperty() sellerId!: string;
  @ApiProperty() username!: string;
  @ApiProperty(S) displayName!: string | null;
  @ApiProperty(S) avatarUrl!: string | null;
  @ApiProperty() isVerified!: boolean;
  @ApiProperty() shopName!: string;
  @ApiProperty({ enum: SHOP_CATEGORIES }) category!: string;
  @ApiProperty() region!: string;
  @ApiProperty() deliveryFeeTzs!: number;
  @ApiProperty() offersPickup!: boolean;
  @ApiProperty() productsOnSale!: number;
  @ApiProperty() isMine!: boolean;
  @ApiProperty({ description: 'Only ever true on your own shop' }) suspended!: boolean;
}
