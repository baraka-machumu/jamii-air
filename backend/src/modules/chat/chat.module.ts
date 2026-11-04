import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { MediaModule } from '../media/media.module.js';
import { ChatController } from './chat.controller.js';
import { ChatEvents } from './chat.events.js';
import { ChatGateway } from './chat.gateway.js';
import { ChatService } from './chat.service.js';

@Module({
  imports: [MediaModule, AuthModule],
  controllers: [ChatController],
  providers: [ChatService, ChatEvents, ChatGateway],
  exports: [ChatEvents],
})
export class ChatModule {}
