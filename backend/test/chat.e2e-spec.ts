// Kidili K5.1 + K5.3 end to end: chat over HTTP and the live gateway (BR-CH-01…10, TRD §19.2).
// The app listens on a free port so real Socket.IO clients can connect: a message sent over REST
// arrives at once on the recipient's socket; read, delivered, typing and deleted follow; a bad
// token is turned away. Photos are private: only the presigned link works.
import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { io, type Socket } from 'socket.io-client';
import { adminSession, as, createApp, mediaProcessor, registerUser, type TestUser, uploadPhoto } from './support.js';

const cid = () => `e2e-${randomBytes(6).toString('hex')}`;

describe('Chat (e2e)', () => {
  let app: INestApplication<App>;
  let base: string;
  const sockets: Socket[] = [];

  /** A connected socket for the user, or the reason it was refused. */
  function connect(token: string): Promise<Socket> {
    const socket = io(base, { path: '/api/v1/socket', transports: ['websocket'], auth: { token }, reconnection: false, forceNew: true });
    sockets.push(socket);
    return new Promise((resolve, reject) => {
      socket.on('auth.failed', () => reject(new Error('auth.failed')));
      // Joined once the server has handled the connection: give it a beat to join the room.
      socket.on('connect', () => setTimeout(() => resolve(socket), 150));
      socket.on('connect_error', reject);
    });
  }

  const next = <T>(socket: Socket, event: string, ms = 3000): Promise<T> => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no ${event}`)), ms);
    socket.once(event, (payload: T) => { clearTimeout(timer); resolve(payload); });
  });

  const send = (from: TestUser, to: TestUser, body: string, clientId = cid()) =>
    as(app, from).post('/api/v1/chats/messages').send({ recipientId: to.id, clientId, kind: 'TEXT', body });

  beforeAll(async () => {
    app = await createApp();
    await app.listen(0);
    const address = (app.getHttpServer() as unknown as Server).address() as AddressInfo;
    base = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    for (const socket of sockets) socket.close();
    await app.close();
  });

  it('a stranger’s message is a request: it arrives live, one only, and read state shows once accepted', async () => {
    const [stranger, me] = [await registerUser(app), await registerUser(app)];
    const mine = await connect(me.accessToken);
    const theirs = await connect(stranger.accessToken);

    const arriving = next<{ body: string; senderId: string }>(mine, 'message.new');
    const sent = (await send(stranger, me, 'Habari!').expect(201)).body;
    expect(sent).toMatchObject({ kind: 'TEXT', body: 'Habari!', senderId: stranger.id, deleted: false, photo: null });
    expect(await arriving).toMatchObject({ id: sent.id, body: 'Habari!' });

    const second = (await send(stranger, me, 'Again').expect(403)).body;
    expect(second.error.code).toBe('MESSAGE_REQUEST_PENDING');
    expect((await as(app, me).get('/api/v1/chats').expect(200)).body.items).toEqual([]);
    const requests = (await as(app, me).get('/api/v1/chats?filter=REQUESTS').expect(200)).body.items;
    expect(requests[0]).toMatchObject({ id: sent.conversationId, state: 'REQUESTED', unreadCount: 1, other: { id: stranger.id } });
    expect((await as(app, me).get('/api/v1/chats/counts').expect(200)).body).toEqual({ unreadChats: 0, requests: 1 });

    const accepted = next(theirs, 'request.accepted');
    expect((await as(app, me).post(`/api/v1/chats/${sent.conversationId}/accept`).expect(200)).body).toEqual({ state: 'ACTIVE' });
    await accepted;
    const read = next<{ readUpTo: string }>(theirs, 'message.read');
    await as(app, me).post(`/api/v1/chats/${sent.conversationId}/read`).send({}).expect(200);
    expect((await read).readUpTo).toBe(sent.id);
    expect((await as(app, stranger).get(`/api/v1/chats/with/${me.id}`).expect(200)).body)
      .toMatchObject({ conversationId: sent.conversationId, theirState: 'ACTIVE', theirReadUpTo: sent.id, canSend: true });
  });

  it('a resend with the same clientId is the same message; delivered, typing and deleted go live', async () => {
    const [a, b] = [await registerUser(app), await registerUser(app)];
    await as(app, b).put(`/api/v1/users/${a.id}/follow`).expect(200);
    const sa = await connect(a.accessToken);
    const clientId = cid();
    const first = (await send(a, b, 'Once', clientId).expect(201)).body;
    const again = (await send(a, b, 'Once', clientId).expect(201)).body;
    expect(again.id).toBe(first.id);

    const delivered = next<{ deliveredUpTo: string }>(sa, 'message.delivered');
    const sb = await connect(b.accessToken); // connecting counts as delivered
    expect((await delivered).deliveredUpTo).toBe(first.id);

    const typing = next<{ conversationId: string; userId: string }>(sa, 'typing');
    sb.emit('typing', { conversationId: first.conversationId });
    expect(await typing).toEqual({ conversationId: first.conversationId, userId: b.id });

    const page = (await as(app, b).get(`/api/v1/chats/${first.conversationId}/messages`).expect(200)).body;
    expect(page.items.map((m: { id: string }) => m.id)).toEqual([first.id]);

    const deleted = next<{ messageId: string }>(sb, 'message.deleted');
    await as(app, b).delete(`/api/v1/messages/${first.id}`).expect(404);
    await as(app, a).delete(`/api/v1/messages/${first.id}`).expect(204);
    expect((await deleted).messageId).toBe(first.id);
    expect((await as(app, b).get(`/api/v1/chats/${first.conversationId}/messages`).expect(200)).body.items[0])
      .toMatchObject({ deleted: true, body: null });
  });

  it('deletes a request (the sender is not let back in) and clears a chat for you only', async () => {
    const [a, b, c] = [await registerUser(app), await registerUser(app), await registerUser(app)];
    const request1 = (await send(c, b, 'Hi from c').expect(201)).body;
    expect((await as(app, b).post(`/api/v1/chats/${request1.conversationId}/decline`).expect(200)).body).toEqual({ state: 'DECLINED' });
    expect((await as(app, b).get('/api/v1/chats?filter=REQUESTS').expect(200)).body.items).toEqual([]);
    await send(c, b, 'Please').expect(403);

    await as(app, b).put(`/api/v1/users/${a.id}/follow`).expect(200);
    const m = (await send(a, b, 'keep?').expect(201)).body;
    await as(app, b).delete(`/api/v1/chats/${m.conversationId}`).expect(204);
    expect((await as(app, b).get(`/api/v1/chats/${m.conversationId}/messages`).expect(200)).body.items).toEqual([]);
    expect((await as(app, a).get(`/api/v1/chats/${m.conversationId}/messages`).expect(200)).body.items).toHaveLength(1);
  });

  it('turns away a socket without a valid token', async () => {
    await expect(connect('not-a-token')).rejects.toThrow('auth.failed');
  });

  it('keeps photos private: the presigned link works, the plain one does not', async () => {
    const [a, b] = [await registerUser(app), await registerUser(app)];
    await as(app, b).put(`/api/v1/users/${a.id}/follow`).expect(200);
    const mediaId = await uploadPhoto(app, a, 'MESSAGE');
    const sent = (await as(app, a).post('/api/v1/chats/messages')
      .send({ recipientId: b.id, clientId: cid(), kind: 'PHOTO', mediaId, body: '  Look at this  ' }).expect(201)).body;
    expect(sent.photo).toMatchObject({ id: mediaId, url: null });
    expect(sent.body).toBe('Look at this'); // a photo keeps its caption
    expect(await (await mediaProcessor(app)).process(mediaId)).toBe('READY');

    const [photo] = (await as(app, b).get(`/api/v1/chats/${sent.conversationId}/messages`).expect(200)).body.items;
    expect(photo.photo.url).toMatch(/X-Amz-Signature=/);
    expect((await fetch(photo.photo.url)).status).toBe(200);
    expect((await fetch(photo.photo.url.split('?')[0])).status).toBe(403);
    await as(app, a).post('/api/v1/media/uploads').send({ kind: 'VIDEO', purpose: 'MESSAGE', mimeType: 'video/mp4', byteSize: 1000 }).expect(400);
  });

  it('a reported message reaches the portal with its context, and Remove deletes it for both (BR-CH-08)', async () => {
    const [a, b] = [await registerUser(app), await registerUser(app)];
    await as(app, b).put(`/api/v1/users/${a.id}/follow`).expect(200);
    await send(a, b, 'first').expect(201);
    const bad = (await send(a, b, 'nasty').expect(201)).body;
    const receipt = (await as(app, b).post('/api/v1/reports').send({ targetType: 'MESSAGE', targetId: bad.id, reason: 'HARASSMENT' }).expect(201)).body;

    const admin = await adminSession(app, 'MODERATOR');
    const asAdmin = (method: 'get' | 'post', url: string) =>
      request(app.getHttpServer())[method](url).set('Authorization', `Bearer ${admin.accessToken}`);
    const detail = (await asAdmin('get', `/api/v1/admin/reports/${receipt.id}`).expect(200)).body;
    expect(detail.target).toMatchObject({ messageId: bad.id, body: 'nasty', context: [expect.objectContaining({ body: 'first', senderUsername: a.username })] });
    expect((await asAdmin('post', `/api/v1/admin/messages/${bad.id}/remove`).send({ note: 'abuse', reportId: receipt.id }).expect(200)).body)
      .toEqual({ messageId: bad.id, conversationId: bad.conversationId, senderId: a.id });
    expect((await as(app, b).get(`/api/v1/chats/${bad.conversationId}/messages`).expect(200)).body.items[0]).toMatchObject({ id: bad.id, deleted: true });
  });
});
