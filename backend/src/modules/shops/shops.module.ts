import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module.js';
import { ShopsController } from './shops.controller.js';
import { ShopsService } from './shops.service.js';

@Module({
  imports: [MediaModule],
  controllers: [ShopsController],
  providers: [ShopsService],
})
export class ShopsModule {}
