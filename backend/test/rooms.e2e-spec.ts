// Kidili K4.3 end to end: Udaku rooms over HTTP (BR-UD-01…11). Rooms are started, found and
// joined; the host posts text, a poll and photos (through the real upload and media worker);
// members react, vote, read and mute; the host bans; reports reach the portal, which hides a
// post, closes the room and gives the verified mark — the way the app and the portal call them.
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { adminSession, as, createApp, mediaProcessor, registerUser, type TestUser, uploadPhoto } from './support.js';

describe('Udaku rooms (e2e)', () => {
  let app: INestApplication<App>;

  async function startRoom(host: TestUser, body: Record<string, unknown> = {}) {
    return (await as(app, host).post('/api/v1/rooms')
      .send({ name: `Room ${randomUUID().slice(0, 8)}`, topic: 'NEWS', about: 'Habari za mtaa', ...body }).expect(201)).body;
  }
  const post = (host: TestUser, roomId: string, body: Record<string, unknown>) =>
    as(app, host).post(`/api/v1/rooms/${roomId}/posts`).send(body);
  const posts = async (viewer: TestUser, roomId: string) =>
    (await as(app, viewer).get(`/api/v1/rooms/${roomId}/posts`).expect(200)).body.items;

  beforeAll(async () => {
    app = await createApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('starts a room, finds it in Rooms to join, joins it, and reads the host’s posts with their reactions', async () => {
    const [host, fan, other] = [await registerUser(app), await registerUser(app), await registerUser(app)];
    const tag = randomUUID().slice(0, 6);
    const room = await startRoom(host, { name: `Simba fans ${tag}`, topic: 'SPORTS' });
    expect(room).toMatchObject({
      name: `Simba fans ${tag}`, topic: 'SPORTS', isListed: true, memberCount: 1, isHost: true, isMember: true,
      host: { id: host.id, isVerified: false }, shareUrl: expect.stringMatching(new RegExp(`/r/${room.id}$`)),
    });

    const found = (await as(app, fan).get(`/api/v1/rooms/discover?topic=SPORTS&q=${tag}`).expect(200)).body.items;
    expect(found.map((r: { id: string }) => r.id)).toEqual([room.id]);
    expect((await as(app, fan).put(`/api/v1/rooms/${room.id}/join`).expect(200)).body).toEqual({ joined: true, memberCount: 2 });

    const text = (await post(host, room.id, { kind: 'TEXT', body: 'Mechi ni leo!' }).expect(201)).body;
    expect(text).toEqual({ id: expect.any(String), status: 'PUBLISHED' });
    expect((await post(fan, room.id, { kind: 'TEXT', body: 'me too' }).expect(403)).body.error.code).toBe('NOT_ROOM_HOST');

    expect((await as(app, fan).get('/api/v1/rooms/counts').expect(200)).body).toEqual({ unreadRooms: 1 });
    const [mine] = (await as(app, fan).get('/api/v1/rooms/mine').expect(200)).body.items;
    expect(mine).toMatchObject({ id: room.id, lastPostPreview: 'Mechi ni leo!', lastPostKind: 'TEXT', unreadCount: 1, isHost: false });

    expect((await as(app, fan).put(`/api/v1/room-posts/${text.id}/reaction`).send({ reaction: 'FIRE' }).expect(200)).body)
      .toEqual({ myReaction: 'FIRE', reactionCount: 1, reactionCounts: { FIRE: 1 } });
    expect((await as(app, other).put(`/api/v1/room-posts/${text.id}/reaction`).send({ reaction: 'FIRE' }).expect(403)).body.error.code)
      .toBe('NOT_A_MEMBER');
    await as(app, fan).put(`/api/v1/room-posts/${text.id}/reaction`).send({ reaction: 'ANGRY' }).expect(400);

    expect((await as(app, fan).post(`/api/v1/rooms/${room.id}/read`).send({}).expect(200)).body).toEqual({ readUpTo: text.id, unreadCount: 0 });
    const [shown] = await posts(fan, room.id);
    expect(shown).toMatchObject({ id: text.id, kind: 'TEXT', body: 'Mechi ni leo!', myReaction: 'FIRE', viewCount: 1, media: [], poll: null });
    expect((await posts(other, room.id))[0].myReaction).toBeNull();

    expect((await as(app, fan).put(`/api/v1/rooms/${room.id}/mute`).expect(200)).body).toEqual({ muted: true });
    expect((await as(app, fan).delete(`/api/v1/rooms/${room.id}/mute`).expect(200)).body).toEqual({ muted: false });
    expect((await as(app, fan).delete(`/api/v1/room-posts/${text.id}/reaction`).expect(200)).body)
      .toEqual({ myReaction: null, reactionCount: 0, reactionCounts: {} });
    expect((await as(app, fan).delete(`/api/v1/rooms/${room.id}/join`).expect(200)).body).toEqual({ joined: false, memberCount: 1 });
    expect((await as(app, host).delete(`/api/v1/rooms/${room.id}/join`).expect(422)).body.error.code).toBe('HOST_CANNOT_LEAVE');
  });

  it('a photo post publishes when the worker is done; a poll shows its results after you vote', async () => {
    const [host, fan] = [await registerUser(app), await registerUser(app)];
    const room = await startRoom(host);
    await as(app, fan).put(`/api/v1/rooms/${room.id}/join`).expect(200);

    const mediaId = await uploadPhoto(app, host, 'ROOM_POST');
    const photo = (await post(host, room.id, { kind: 'PHOTO', body: 'Uwanjani', mediaIds: [mediaId] }).expect(201)).body;
    expect(photo.status).toBe('PROCESSING');
    expect(await posts(fan, room.id)).toEqual([]);
    expect(await (await mediaProcessor(app)).process(mediaId)).toBe('READY');
    const [shown] = await posts(fan, room.id);
    expect(shown).toMatchObject({ id: photo.id, kind: 'PHOTO', media: [{ kind: 'IMAGE', url: expect.stringMatching(/feed\.webp$/) }] });

    const poll = (await post(host, room.id, { kind: 'POLL', body: 'Nani atashinda?', pollOptions: ['Simba', 'Yanga'] }).expect(201)).body;
    const before = (await posts(fan, room.id))[0].poll;
    expect(before).toMatchObject({ myOptionId: null, voteCount: null, options: [{ label: 'Simba', voteCount: null }, { label: 'Yanga' }] });
    const voted = (await as(app, fan).post(`/api/v1/room-posts/${poll.id}/vote`).send({ optionId: before.options[1].id }).expect(200)).body;
    expect(voted).toMatchObject({ myOptionId: before.options[1].id, voteCount: 1, options: [{ voteCount: 0 }, { voteCount: 1 }] });
    expect((await as(app, fan).post(`/api/v1/room-posts/${poll.id}/vote`).send({ optionId: before.options[0].id }).expect(409)).body.error.code)
      .toBe('ALREADY_VOTED');
    expect((await post(host, room.id, { kind: 'POLL', body: 'One?', pollOptions: ['Only'] }).expect(400)).body.error.code).toBe('POLL_OPTIONS_INVALID');

    await as(app, host).delete(`/api/v1/room-posts/${poll.id}`).expect(204);
    expect((await posts(fan, room.id)).map((p: { id: string }) => p.id)).toEqual([photo.id]);
  });

  it('an unlisted room opens by link only; the host edits it, lists members and bans one', async () => {
    const [host, a, b] = [await registerUser(app), await registerUser(app), await registerUser(app)];
    const room = await startRoom(host, { isListed: false });
    expect((await as(app, a).get(`/api/v1/rooms/discover?q=${encodeURIComponent(room.name)}`).expect(200)).body.items).toEqual([]);
    expect((await as(app, a).get(`/api/v1/rooms/${room.id}`).expect(200)).body).toMatchObject({ isMember: false, isListed: false });
    await as(app, a).put(`/api/v1/rooms/${room.id}/join`).expect(200);
    await as(app, b).put(`/api/v1/rooms/${room.id}/join`).expect(200);

    const edited = (await as(app, host).patch(`/api/v1/rooms/${room.id}`).send({ about: null, topic: 'MUSIC' }).expect(200)).body;
    expect(edited).toMatchObject({ about: null, topic: 'MUSIC', name: room.name });
    await as(app, a).patch(`/api/v1/rooms/${room.id}`).send({ topic: 'NEWS' }).expect(403);

    const members = (await as(app, host).get(`/api/v1/rooms/${room.id}/members`).expect(200)).body.items;
    expect(members.map((m: { user: { id: string } }) => m.user.id).sort()).toEqual([host.id, a.id, b.id].sort());
    expect((await as(app, host).post(`/api/v1/rooms/${room.id}/members/${b.id}/ban`).expect(200)).body)
      .toEqual({ userId: b.id, isMember: false, banned: true });
    expect((await as(app, b).get(`/api/v1/rooms/${room.id}`).expect(404)).body.error.code).toBe('ROOM_NOT_FOUND');
    const banned = (await as(app, host).get(`/api/v1/rooms/${room.id}/members?banned=true`).expect(200)).body.items;
    expect(banned.map((m: { user: { id: string } }) => m.user.id)).toEqual([b.id]);
    await as(app, a).get(`/api/v1/rooms/${room.id}/members`).expect(403);
    expect((await as(app, host).post(`/api/v1/rooms/${room.id}/members/${b.id}/unban`).expect(200)).body)
      .toEqual({ userId: b.id, isMember: false, banned: false });
    expect((await as(app, b).get(`/api/v1/rooms/${room.id}`).expect(200)).body.isMember).toBe(false);

    const link = await request(app.getHttpServer()).get(`/r/${room.id}`).expect(200);
    expect(link.text).toContain(`jamiiair://r/${room.id}`);
    await as(app, host).delete(`/api/v1/rooms/${room.id}`).expect(204);
    await as(app, a).get(`/api/v1/rooms/${room.id}`).expect(404);
  });

  it('reports reach the portal; the admin hides a post, closes the room and verifies it and the host (BR-UD-09, BR-UD-11)', async () => {
    const [host, member] = [await registerUser(app), await registerUser(app)];
    const room = await startRoom(host);
    await as(app, member).put(`/api/v1/rooms/${room.id}/join`).expect(200);
    const bad = (await post(host, room.id, { kind: 'TEXT', body: 'uvumi mbaya' }).expect(201)).body;
    const onPost = (await as(app, member).post('/api/v1/reports').send({ targetType: 'ROOM_POST', targetId: bad.id, reason: 'FALSE_INFORMATION' }).expect(201)).body;
    await as(app, member).post('/api/v1/reports').send({ targetType: 'ROOM', targetId: room.id, reason: 'HARASSMENT' }).expect(201);

    const admin = await adminSession(app, 'MODERATOR');
    const asAdmin = (method: 'get' | 'post', url: string) =>
      request(app.getHttpServer())[method](url).set('Authorization', `Bearer ${admin.accessToken}`);
    const queue = (await asAdmin('get', '/api/v1/admin/reports?type=ROOM_POST&limit=50').expect(200)).body.items;
    expect(queue.find((r: { reportId: string }) => r.reportId === onPost.id)).toMatchObject({
      targetType: 'ROOM_POST', targetRoomPostId: bad.id, targetPreview: 'uvumi mbaya', reportedUserId: host.id,
    });
    const detail = (await asAdmin('get', `/api/v1/admin/reports/${onPost.id}`).expect(200)).body;
    expect(detail.target).toMatchObject({ roomPostId: bad.id, roomId: room.id, roomName: room.name, body: 'uvumi mbaya' });

    const rooms = (await asAdmin('get', `/api/v1/admin/rooms?q=${encodeURIComponent(room.name)}`).expect(200)).body.items;
    expect(rooms[0]).toMatchObject({ roomId: room.id, openReports: 2, hostUsername: host.username, memberCount: 2 });

    expect((await asAdmin('post', `/api/v1/admin/room-posts/${bad.id}/hide`).send({ note: 'False rumour', reportId: onPost.id }).expect(200)).body)
      .toEqual({ roomPostId: bad.id, status: 'HIDDEN' });
    expect(await posts(member, room.id)).toEqual([]);
    expect((await posts(host, room.id))[0]).toMatchObject({ status: 'HIDDEN', hiddenReason: 'False rumour' });

    expect((await asAdmin('post', `/api/v1/admin/rooms/${room.id}/close`).send({ note: 'Spreading rumours' }).expect(200)).body)
      .toEqual({ roomId: room.id, closed: true });
    expect((await as(app, member).get(`/api/v1/rooms/${room.id}`).expect(200)).body).toMatchObject({ closed: true, closedReason: null });
    expect((await as(app, host).get(`/api/v1/rooms/${room.id}`).expect(200)).body.closedReason).toBe('Spreading rumours');
    expect((await post(host, room.id, { kind: 'TEXT', body: 'still here' }).expect(409)).body.error.code).toBe('ROOM_CLOSED');
    await asAdmin('post', `/api/v1/admin/rooms/${room.id}/reopen`).send({ note: 'Appeal accepted' }).expect(200);

    await asAdmin('post', `/api/v1/admin/rooms/${room.id}/verify`).send({ note: 'Official fan club' }).expect(200);
    await asAdmin('post', `/api/v1/admin/users/${host.id}/verify`).send({ note: 'Known host' }).expect(200);
    expect((await as(app, member).get(`/api/v1/rooms/${room.id}`).expect(200)).body).toMatchObject({ isVerified: true, host: { isVerified: true } });
    expect((await as(app, member).get(`/api/v1/users/${host.username}`).expect(200)).body.isVerified).toBe(true);
    const page = (await asAdmin('get', `/api/v1/admin/rooms/${room.id}`).expect(200)).body;
    expect(page).toMatchObject({ roomId: room.id, isVerified: true, hostIsVerified: true });
    expect(page.moderationHistory.map((m: { action: string }) => m.action)).toEqual(['VERIFY_ROOM', 'REOPEN_ROOM', 'CLOSE_ROOM', 'HIDE_ROOM_POST']);
    expect((await asAdmin('get', `/api/v1/admin/users/${host.id}`).expect(200)).body.isVerified).toBe(true);

    await asAdmin('post', `/api/v1/admin/rooms/${room.id}/unverify`).send({ note: 'No longer official' }).expect(200);
    await asAdmin('post', `/api/v1/admin/users/${host.id}/unverify`).send({ note: 'Mistake' }).expect(200);
    expect((await asAdmin('post', `/api/v1/admin/room-posts/${bad.id}/unhide`).send({ note: 'Was true after all' }).expect(200)).body)
      .toEqual({ roomPostId: bad.id, status: 'PUBLISHED' });
    expect((await as(app, member).get(`/api/v1/rooms/${room.id}`).expect(200)).body).toMatchObject({ isVerified: false, host: { isVerified: false } });
    expect((await posts(member, room.id)).map((p: { id: string }) => p.id)).toEqual([bad.id]);
  });

  it('refuses a bad name, a taken one and post media of the wrong purpose; replays an Idempotency-Key', async () => {
    const host = await registerUser(app);
    const room = await startRoom(host);
    await as(app, host).post('/api/v1/rooms').send({ name: 'x', topic: 'NEWS' }).expect(400);
    await as(app, host).post('/api/v1/rooms').send({ name: 'Nice room', topic: 'GOSSIP' }).expect(400);
    expect((await as(app, host).post('/api/v1/rooms').send({ name: room.name.toUpperCase(), topic: 'NEWS' }).expect(409)).body.error.code)
      .toBe('ROOM_NAME_TAKEN');
    const postMedia = await uploadPhoto(app, host, 'POST');
    expect((await post(host, room.id, { kind: 'PHOTO', mediaIds: [postMedia] }).expect(400)).body.error.code).toBe('MEDIA_NOT_ATTACHABLE');

    const key = randomUUID();
    const first = (await post(host, room.id, { kind: 'TEXT', body: 'once' }).set('Idempotency-Key', key).expect(201)).body;
    const again = (await post(host, room.id, { kind: 'TEXT', body: 'once' }).set('Idempotency-Key', key).expect(201)).body;
    expect(again.id).toBe(first.id);
    expect((await posts(host, room.id))).toHaveLength(1);
  });
});
