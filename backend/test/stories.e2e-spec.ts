// Kidili K3.3 end to end: stories over HTTP (BR-ST-01…08). A story's photo goes through the real
// upload and the media worker; the tray, a person's stories, views, likes, the viewers list,
// delete, reports and the admin's Remove are driven the way the app and the portal call them.
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { adminSession, as, backdate, block, createApp, mediaProcessor, registerUser, type TestUser, uploadPhoto } from './support.js';

describe('Stories (e2e)', () => {
  let app: INestApplication<App>;

  /** Upload → POST /stories → the worker: the story's id, now live. */
  async function postStory(user: TestUser, text?: string): Promise<string> {
    const mediaId = await uploadPhoto(app, user, 'STORY');
    const created = (await as(app, user).post('/api/v1/stories').send({ mediaId, text }).expect(201)).body;
    expect(created).toEqual({ id: expect.any(String), status: 'PROCESSING' });
    expect(await (await mediaProcessor(app)).process(mediaId)).toBe('READY');
    return created.id as string;
  }

  const trayIds = async (viewer: TestUser) =>
    ((await as(app, viewer).get('/api/v1/stories').expect(200)).body.items as { author: { id: string } }[]).map((i) => i.author.id);
  const storiesOf = async (viewer: TestUser, author: TestUser) =>
    (await as(app, viewer).get(`/api/v1/users/${author.id}/stories`).expect(200)).body.items;

  beforeAll(async () => {
    app = await createApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('posts a photo story that followers see in the tray and play, with its text and full-screen image', async () => {
    const [me, fan] = [await registerUser(app), await registerUser(app)];
    await as(app, fan).put(`/api/v1/users/${me.id}/follow`).expect(200);
    const storyId = await postStory(me, 'Habari za asubuhi');

    expect(await trayIds(fan)).toContain(me.id);
    const [mine] = (await as(app, me).get('/api/v1/stories').expect(200)).body.items;
    expect(mine).toMatchObject({ isMe: true, storyCount: 1, unseenCount: 0, processing: false, author: { id: me.id } });

    const [story] = await storiesOf(fan, me);
    expect(story).toMatchObject({
      id: storyId, text: 'Habari za asubuhi', isMine: false, viewedByMe: false, likedByMe: false, viewCount: null,
      author: { id: me.id, username: me.username },
      media: { kind: 'IMAGE', url: expect.stringMatching(/feed\.webp$/), width: 1080, height: 810 },
    });
    expect(new Date(story.expiresAt).getTime() - new Date(story.createdAt).getTime()).toBe(86_400_000);
    expect((await storiesOf(me, me))[0]).toMatchObject({ isMine: true, viewCount: 0, likeCount: 0 });
  });

  it('counts a view and a like once, and shows the author who viewed', async () => {
    const [me, fan] = [await registerUser(app), await registerUser(app)];
    const storyId = await postStory(me);
    expect((await as(app, fan).post(`/api/v1/stories/${storyId}/view`).expect(200)).body).toEqual({ viewCount: 1, counted: true });
    expect((await as(app, fan).post(`/api/v1/stories/${storyId}/view`).expect(200)).body).toEqual({ viewCount: 1, counted: false });
    expect((await as(app, me).post(`/api/v1/stories/${storyId}/view`).expect(200)).body.counted).toBe(false);
    expect((await as(app, fan).put(`/api/v1/stories/${storyId}/like`).expect(200)).body).toEqual({ liked: true, likeCount: 1 });

    const viewers = (await as(app, me).get(`/api/v1/stories/${storyId}/viewers`).expect(200)).body;
    expect(viewers).toEqual({ items: [{ user: expect.objectContaining({ id: fan.id }), viewedAt: expect.any(String), liked: true }], nextCursor: null });
    await as(app, fan).get(`/api/v1/stories/${storyId}/viewers`).expect(404);
    expect((await as(app, fan).delete(`/api/v1/stories/${storyId}/like`).expect(200)).body).toEqual({ liked: false, likeCount: 0 });
  });

  it('hides stories across a block and from a private account’s non-followers; 404 on a view', async () => {
    const [me, other] = [await registerUser(app), await registerUser(app)];
    const storyId = await postStory(me);
    await as(app, me).patch('/api/v1/me').send({ isPrivate: true }).expect(200);
    expect(await storiesOf(other, me)).toEqual([]);
    const notFound = (await as(app, other).post(`/api/v1/stories/${storyId}/view`).expect(404)).body;
    expect(notFound.error.code).toBe('STORY_NOT_FOUND');

    await as(app, me).patch('/api/v1/me').send({ isPrivate: false }).expect(200);
    expect(await storiesOf(other, me)).toHaveLength(1);
    await block(app, me, other);
    expect(await storiesOf(other, me)).toEqual([]);
  });

  it('ends after 24 hours (BR-ST-02)', async () => {
    const [me, fan] = [await registerUser(app), await registerUser(app)];
    await as(app, fan).put(`/api/v1/users/${me.id}/follow`).expect(200);
    const storyId = await postStory(me);
    await backdate('UPDATE stories SET expires_at = now() - interval \'1 second\' WHERE id = $1', [storyId]);
    expect(await storiesOf(fan, me)).toEqual([]);
    expect(await trayIds(fan)).not.toContain(me.id);
  });

  it('deletes your own story at once; someone else’s is 404', async () => {
    const [me, other] = [await registerUser(app), await registerUser(app)];
    const storyId = await postStory(me);
    await as(app, other).delete(`/api/v1/stories/${storyId}`).expect(404);
    await as(app, me).delete(`/api/v1/stories/${storyId}`).expect(204);
    await as(app, me).delete(`/api/v1/stories/${storyId}`).expect(204);
    expect(await storiesOf(other, me)).toEqual([]);
  });

  it('refuses post media, a missing upload, text over 200 and a video as an avatar; replays an Idempotency-Key', async () => {
    const me = await registerUser(app);
    const postMedia = await uploadPhoto(app, me, 'POST');
    expect((await as(app, me).post('/api/v1/stories').send({ mediaId: postMedia }).expect(400)).body.error.code).toBe('MEDIA_NOT_ATTACHABLE');
    await as(app, me).post('/api/v1/stories').send({ mediaId: randomUUID() }).expect(404);
    const mediaId = await uploadPhoto(app, me, 'STORY');
    await as(app, me).post('/api/v1/stories').send({ mediaId, text: 'x'.repeat(201) }).expect(400);
    await as(app, me).post('/api/v1/media/uploads')
      .send({ kind: 'VIDEO', purpose: 'AVATAR', mimeType: 'video/mp4', byteSize: 1000 }).expect(400);
    await as(app, me).post('/api/v1/media/uploads')
      .send({ kind: 'VIDEO', purpose: 'STORY', mimeType: 'video/mp4', byteSize: 1000 }).expect(201);

    const key = randomUUID();
    const first = (await as(app, me).post('/api/v1/stories').set('Idempotency-Key', key).send({ mediaId }).expect(201)).body;
    const again = (await as(app, me).post('/api/v1/stories').set('Idempotency-Key', key).send({ mediaId }).expect(201)).body;
    expect(again.id).toBe(first.id);
  });

  it('a report reaches the moderation queue with the story, and Remove takes it down (BR-ST-08)', async () => {
    const [me, other] = [await registerUser(app), await registerUser(app)];
    const storyId = await postStory(me, 'spam here');
    const receipt = (await as(app, other).post('/api/v1/reports').send({ targetType: 'STORY', targetId: storyId, reason: 'SPAM' }).expect(201)).body;

    const admin = await adminSession(app, 'MODERATOR');
    const asAdmin = (method: 'get' | 'post', url: string) =>
      request(app.getHttpServer())[method](url).set('Authorization', `Bearer ${admin.accessToken}`);
    const queue = (await asAdmin('get', '/api/v1/admin/reports?type=STORY&limit=50').expect(200)).body.items;
    expect(queue.find((r: { reportId: string }) => r.reportId === receipt.id)).toMatchObject({
      targetType: 'STORY', targetStoryId: storyId, targetPreview: 'spam here', targetThumbUrl: expect.stringMatching(/thumb\.webp$/),
    });
    const detail = (await asAdmin('get', `/api/v1/admin/reports/${receipt.id}`).expect(200)).body;
    expect(detail.target).toMatchObject({ storyId, text: 'spam here', kind: 'IMAGE', feedUrl: expect.stringMatching(/feed\.webp$/) });

    expect((await asAdmin('post', `/api/v1/admin/stories/${storyId}/remove`).send({ note: 'spam', reportId: receipt.id }).expect(200)).body)
      .toEqual({ storyId, status: 'HIDDEN' });
    expect(await storiesOf(other, me)).toEqual([]);
    expect((await asAdmin('get', `/api/v1/admin/reports/${receipt.id}`).expect(200)).body.status).toBe('RESOLVED');
  });
});
