// Socket.IO over the Redis adapter (TRD §19.2): an event published on one API instance reaches
// sockets connected to any other, so a second instance (TRD §17 stage 3) needs no change. Two
// connections of its own: Redis pub/sub cannot share the API's command connection.
import { type INestApplicationContext, Logger } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { Redis } from 'ioredis';
import type { Server, ServerOptions } from 'socket.io';

export class RedisIoAdapter extends IoAdapter {
  private readonly logger = new Logger(RedisIoAdapter.name);
  private readonly pub: Redis;
  private readonly sub: Redis;

  constructor(app: INestApplicationContext, redisUrl: string) {
    super(app);
    this.pub = new Redis(redisUrl, { lazyConnect: false });
    this.sub = this.pub.duplicate();
    // ioredis reconnects by itself; without a listener a dropped connection is an unhandled error.
    for (const client of [this.pub, this.sub]) client.on('error', (error: Error) => this.logger.warn({ err: error.message }, 'socket redis'));
  }

  override createIOServer(port: number, options?: ServerOptions): Server {
    const server = super.createIOServer(port, options) as Server;
    server.adapter(createAdapter(this.pub, this.sub));
    return server;
  }

  override async close(server: Server): Promise<void> {
    await super.close(server);
    this.pub.disconnect();
    this.sub.disconnect();
  }
}
