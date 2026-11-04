// Live chat events (TRD §19.2): the API publishes to a person's room `user:<id>` after the
// procedure that changed something has committed. Through the Redis adapter a room reaches that
// person's sockets on any API instance. Events: message.new, message.read, message.delivered,
// message.deleted, typing, request.accepted. Best effort: someone not connected learns it from
// the next fetch (and from a push for a new message).
import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';

export type ChatEvent = 'message.new' | 'message.read' | 'message.delivered' | 'message.deleted' | 'typing' | 'request.accepted';

@Injectable()
export class ChatEvents {
  private server?: Server;

  /** Called by the gateway once Socket.IO is up. */
  attach(server: Server): void {
    this.server = server;
  }

  toUser(userId: string, event: ChatEvent, payload: object): void {
    this.server?.to(room(userId)).emit(event, payload);
  }
}

export const room = (userId: string) => `user:${userId}`;
