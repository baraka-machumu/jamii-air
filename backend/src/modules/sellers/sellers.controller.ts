// /api/v1/sellers and /api/v1/me/seller (TRD §5.1, Kidili K6a): apply to sell, where you stand,
// and an approved seller's shop settings. User token required.
import { Body, Controller, Get, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { type AuthUser, CurrentUser } from '../../common/auth/auth.decorators.js';
import { MySeller, SellerApplicationDto, SellerSettings, SellerSettingsDto } from './sellers.dto.js';
import { SellersService } from './sellers.service.js';

const DAY = 24 * 3_600_000;

@ApiTags('sellers')
@ApiBearerAuth()
@Controller()
export class SellersController {
  constructor(private readonly sellers: SellersService) {}

  @Post('sellers/applications')
  @Throttle({ default: { limit: 5, ttl: DAY } })
  @ApiOperation({ summary: 'Apply to sell (BR-SH-02): shop, payout number, NIDA number and an ID photo; Kidili reviews it' })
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
