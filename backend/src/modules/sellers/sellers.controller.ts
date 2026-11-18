// /api/v1/sellers and /api/v1/me/seller (TRD §5.1, Kidili K6a, K6a.2): sign in to your Lipa merchant
// account, apply to sell, where you stand, and an approved seller's shop settings. User token required.
import { Body, Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { type AuthUser, CurrentUser } from '../../common/auth/auth.decorators.js';
import { MerchantCheck, MerchantCheckDto, MySeller, SellerApplicationDto, SellerSettings, SellerSettingsDto } from './sellers.dto.js';
import { SellersService } from './sellers.service.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

@ApiTags('sellers')
@ApiBearerAuth()
@Controller()
export class SellersController {
  constructor(private readonly sellers: SellersService) {}

  @Post('sellers/merchant-check')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: HOUR } })
  @ApiOperation({
    summary: 'Apply to sell, step one (K6a.2): sign in to your Lipa merchant account. Answers what the form starts from and a merchant token for the application',
    description: '422 MERCHANT_LOGIN_FAILED: Lipa refused the code or password. 409 MERCHANT_IN_USE: the account is behind another shop or waiting application. 503 MERCHANT_UNAVAILABLE: Lipa did not answer. 429 after five refused sign-ins to one code in an hour.',
  })
  @ApiResponse({ status: 200, type: MerchantCheck })
  checkMerchant(@CurrentUser() user: AuthUser, @Body() dto: MerchantCheckDto): Promise<MerchantCheck> {
    return this.sellers.checkMerchant(user.id, dto);
  }

  @Post('sellers/applications')
  @Throttle({ default: { limit: 5, ttl: DAY } })
  @ApiOperation({
    summary: 'Apply to sell (BR-SH-02): the merchant token, shop, payout number and an ID photo; Kidili reviews it',
    description: 'The name and NIDA number come from the Lipa account when it has them. 422 MERCHANT_CHECK_EXPIRED: sign in to Lipa again.',
  })
  @ApiResponse({ status: 201, type: MySeller })
  apply(@CurrentUser() user: AuthUser, @Body() dto: SellerApplicationDto): Promise<MySeller> {
    return this.sellers.apply(user.id, dto);
  }

  @Get('me/seller')
  @ApiOperation({ summary: 'Where you stand as a seller: your shop if approved, and your latest application' })
  @ApiResponse({ status: 200, type: MySeller })
  mine(@CurrentUser() user: AuthUser): Promise<MySeller> {
    return this.sellers.mine(user.id);
  }

  @Patch('me/seller')
  @ApiOperation({ summary: 'My shop: the one delivery fee per shop order and pick-up (Q-K5)' })
  @ApiResponse({ status: 200, type: SellerSettings })
  settings(@CurrentUser() user: AuthUser, @Body() dto: SellerSettingsDto): Promise<SellerSettings> {
    return this.sellers.updateSettings(user.id, dto);
  }
}
