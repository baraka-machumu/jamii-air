// /api/v1/products, /api/v1/shops and /api/v1/me/products (TRD §5.1, Kidili K6b): an approved
// seller's catalogue, Shops, the product page and a seller's shop card. User token required.
import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { type AuthUser, CurrentUser } from '../../common/auth/auth.decorators.js';
import { IdempotencyKey } from '../../common/http/request-headers.js';
import { PageQuery } from '../users/users.dto.js';
import { MyProductPage, Product, ProductDto, ProductState, Shop, ShopProductPage, ShopProductsQuery } from './shops.dto.js';
import { ShopsService } from './shops.service.js';

const HOUR = 3_600_000;

@ApiTags('shops')
@ApiBearerAuth()
@Controller()
export class ShopsController {
  constructor(private readonly shops: ShopsService) {}

  @Post('products')
  @Throttle({ default: { limit: 60, ttl: HOUR } })
  @ApiOperation({ summary: 'List a product (approved sellers, BR-SH-04): 1–10 photos, price, options with stock' })
  @ApiHeader({ name: 'Idempotency-Key', required: false, description: 'Retry-safe create: a repeat within 24 h returns the same product' })
  @ApiResponse({ status: 201, type: Product })
  create(@CurrentUser() user: AuthUser, @Body() dto: ProductDto, @IdempotencyKey() idempotencyKey?: string): Promise<Product> {
    return this.shops.create(user.id, dto, idempotencyKey);
  }

  @Get('products/:id')
  @ApiOperation({ summary: 'A product on sale, or your own (BR-SH-05)' })
  @ApiResponse({ status: 200, type: Product })
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<Product> {
    return this.shops.get(user.id, id);
  }

  @Put('products/:id')
  @Throttle({ default: { limit: 120, ttl: HOUR } })
  @ApiOperation({ summary: 'Edit your product: the whole product again; photos left out are deleted' })
  @ApiResponse({ status: 200, type: Product })
  update(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ProductDto): Promise<Product> {
    return this.shops.update(user.id, id, dto);
  }

  @Post('products/:id/pause')
  @HttpCode(200)
  @ApiOperation({ summary: 'Take your product off sale for now' })
  @ApiResponse({ status: 200, type: ProductState })
  pause(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<ProductState> {
    return this.shops.setPaused(user.id, id, true);
  }

  @Post('products/:id/resume')
  @HttpCode(200)
  @ApiOperation({ summary: 'Put your paused product back on sale' })
  @ApiResponse({ status: 200, type: ProductState })
  resume(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<ProductState> {
    return this.shops.setPaused(user.id, id, false);
  }

  @Delete('products/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete your product: gone from Shops, its photos deleted' })
  @ApiResponse({ status: 204 })
  delete(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.shops.delete(user.id, id);
  }

  @Get('me/products')
  @ApiOperation({ summary: 'My shop → Products: yours, newest first, with their state and stock' })
  @ApiResponse({ status: 200, type: MyProductPage })
  mine(@CurrentUser() user: AuthUser, @Query() page: PageQuery): Promise<MyProductPage> {
    return this.shops.mine(user.id, page.cursor, page.limit);
  }

  @Get('shops/products')
  @ApiOperation({ summary: 'Shops: products on sale, newest first, by category, search or one seller (BR-SH-01)' })
  @ApiResponse({ status: 200, type: ShopProductPage })
  list(@CurrentUser() user: AuthUser, @Query() q: ShopProductsQuery): Promise<ShopProductPage> {
    return this.shops.list(user.id, q);
  }

  @Get('shops/:sellerId')
  @ApiOperation({ summary: 'A seller’s shop card, for their profile and Shop tab' })
  @ApiResponse({ status: 200, type: Shop })
  shop(@CurrentUser() user: AuthUser, @Param('sellerId', ParseUUIDPipe) sellerId: string): Promise<Shop> {
    return this.shops.shop(user.id, sellerId);
  }
}
