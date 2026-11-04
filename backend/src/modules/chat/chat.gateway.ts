// The live connection for chat (TRD §19.2, ADR-014; BR-CH-02, 03). Socket.IO at /api/v1/socket,
// WebSocket only, behind the same nginx `/api/` location as the API (which must pass the upgrade).
// The app connects while in the foreground with its access token in `auth.token`; the account must
// be ACTIVE (AU-05), else the socket is closed with `auth.failed`. Each socket joins `user:<id>`,
// where ChatEvents publishes; through the Redis adapter that works across API instances.
//
// From the app: `typing { conversationId }` (passed on to the other person while you may write to
// them; at most one every 2 s per chat) and `delivered` (what has reached the phone). Connecting
// counts as delivered too. Sending is REST (POST /chats/messages), so it is retry-safe.
import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket, MessageBody, type OnGatewayConnection, type OnGatewayInit, SubscribeMessage, WebSocketGateway,
} from '@nestjs/websockets';
import { SkipThrottle } from '@nestjs/throttler';
import type { Server, Socket } from 'socket.io';
import { ACCESS_AUDIENCE } from '../../common/auth/jwt-auth.guard.js';
import { UserStatusCache } from '../../common/auth/user-status.cache.js';
import { ChatEvents, room } from './chat.events.js';
import { ChatService } from './chat.service.js';

export const SOCKET_PATH = '/api/v1/socket';
const TYPING_EVERY_MS = 2000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface SocketData { userId: string; typedAt: Map<string, number> }

@SkipThrottle()
@WebSocketGateway({ path: SOCKET_PATH, transports: ['websocket'], cors: { origin: false }, serveClient: false })
export class ChatGateway implements OnGatewayInit, OnGatewayConnection {
  private readonly logger = new Logger(ChatGateway.name);

  constructor(
    private readonly jwt: JwtService,
    private readonly statuses: UserStatusCache,
    private readonly events: ChatEvents,
    private readonly chat: ChatService,
  ) {}

  afterInit(server: Server): void {
    this.events.attach(server);
  }

  async handleConnection(socket: Socket): Promise<void> {
    const token = (socket.handshake.auth as { token?: unknown } | undefined)?.token;
    let userId: string;
    try {
      if (typeof token !== 'string') throw new Error('no token');
      userId = (await this.jwt.verifyAsync<{ sub: string }>(token, { audience: ACCESS_AUDIENCE, algorithms: ['HS256'] })).sub;
      if ((await this.statuses.get(userId)) !== 'ACTIVE') throw new Error('not active');
    } catch {
      socket.emit('auth.failed', { code: 'TOKEN_INVALID' });
      socket.disconnect(true);
      return;
    }
    (socket.data as SocketData) = { userId, typedAt: new Map() };
    await socket.join(room(userId));
    await this.chat.delivered(userId).catch((error: unknown) => this.logger.warn({ err: error }, 'delivered on connect failed'));
  }

  @SubscribeMessage('typing')
  async typing(@ConnectedSocket() socket: Socket, @MessageBody() body: { conversationId?: unknown } | undefined): Promise<void> {
    const data = socket.data as SocketData | undefined;
    const conversationId = body?.conversationId;
    if (!data?.userId || typeof conversationId !== 'string' || !UUID.test(conversationId)) return;
    const now = Date.now();
    if (now - (data.typedAt.get(conversationId) ?? 0) < TYPING_EVERY_MS) return;
    data.typedAt.set(conversationId, now);
    const other = await this.chat.typingTarget(data.userId, conversationId).catch(() => null);
    if (other) this.events.toUser(other, 'typing', { conversationId, userId: data.userId });
  }

  @SubscribeMessage('delivered')
  async delivered(@ConnectedSocket() socket: Socket): Promise<void> {
    const data = socket.data as SocketData | undefined;
    if (data?.userId) await this.chat.delivered(data.userId).catch(() => undefined);
  }
}
