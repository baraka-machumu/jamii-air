import { Module } from '@nestjs/common';
import { LipaMerchantClient } from '../../infrastructure/lipa/lipa-merchant.client.js';
import { MediaModule } from '../media/media.module.js';
import { SellersController } from './sellers.controller.js';
import { SellersService } from './sellers.service.js';

@Module({
  imports: [MediaModule],
  controllers: [SellersController],
  providers: [SellersService, LipaMerchantClient],
})
export class SellersModule {}
