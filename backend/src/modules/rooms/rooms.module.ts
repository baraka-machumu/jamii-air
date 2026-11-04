import { Module } from '@nestjs/common';
import { LinksModule } from '../links/links.module.js';
import { MediaModule } from '../media/media.module.js';
import { RoomsController } from './rooms.controller.js';
import { RoomsService } from './rooms.service.js';

@Module({
  imports: [MediaModule, LinksModule],
  controllers: [RoomsController],
  providers: [RoomsService],
})
export class RoomsModule {}
