// Increment K, stage K3.2 (BRS §6.3): 24-hour stories (BR-ST-01…08). A story is PROCESSING until
// its media is READY, then live for 24 hours, seen by the same people as the author's posts;
// views and likes count once per person; the author sees who viewed; the expiry job deletes the
// media, except while a report is open; an admin can remove one.
import {
  backdate, block, createAdmin, createUser, expectJa, follow, hash, one, owner, q, setUserStatus, variantsFor, videoVariantsFor,
} from './helpers.ts';

const BLURHASH = 'LEHV6nWB2yk8pyo0adR*.7kCMdnj';

const setPrivate = (userId: string, isPrivate: boolean) =>
  one('SELECT * FROM fn_update_profile($1, $2)', [userId, JSON.stringify({ isPrivate })]);

async function storyUpload(userId: string, video = false): Promise<string> {
  const row = video
    ? await one(`SELECT * FROM fn_create_upload_intent($1, 'VIDEO', 'STORY', 'video/mp4', 4000000)`, [userId])
    : await one(`SELECT * FROM fn_create_upload_intent($1, 'IMAGE', 'STORY', 'image/jpeg', 2048)`, [userId]);
  return row.media_id;
}

/** A story through the real flow: upload intent → fn_create_story → fn_complete_media_processing. */
async function createStory(userId: string, opts: { text?: string; video?: boolean; publish?: boolean } = {}) {
  const mediaId = await storyUpload(userId, opts.video);
  const row = await one('SELECT * FROM fn_create_story($1, $2, $3, NULL, NULL)', [userId, mediaId, opts.text ?? null]);
  if (opts.publish ?? true) {
    await (opts.video
      ? one('SELECT * FROM fn_complete_media_processing($1, 720, 1280, $2, $3, 15000)',
          [mediaId, BLURHASH, JSON.stringify(videoVariantsFor(userId, mediaId))])
      : one('SELECT * FROM fn_complete_media_processing($1, 1080, 1920, $2, $3)',
          [mediaId, BLURHASH, JSON.stringify(variantsFor(userId, mediaId))]));
  }
  return { storyId: row.story_id as string, mediaId, created: row };
}

const tray = (viewer: string) => q('SELECT * FROM fn_get_story_tray($1)', [viewer]);
const stories = (viewer: string, author: string) => q('SELECT * FROM fn_get_user_stories($1, $2)', [viewer, author]);
const view = (viewer: string, story: string) => one('SELECT * FROM fn_view_story($1, $2)', [viewer, story]);
const like = (viewer: string, story: string, liked = true) => one('SELECT * FROM fn_set_story_like($1, $2, $3)', [viewer, story, liked]);
const viewers = (viewer: string, story: string) => q('SELECT * FROM fn_get_story_viewers($1, $2, NULL, NULL, 20)', [viewer, story]);
const storyRow = (id: string) => one('SELECT * FROM stories WHERE id = $1', [id], owner);
const endStory = (id: string, ago = '2 hours') =>
  backdate(`UPDATE stories SET expires_at = now() - $2::interval WHERE id = $1`, [id, ago]);

async function drainExpiry(): Promise<void> {
  while ((await one('SELECT processed FROM fn_maint_expire_stories(500)')).processed > 0) { /* drain */ }
}

describe('fn_create_story (BR-ST-01)', () => {
  it('is PROCESSING until its media is READY, then live for 24 hours', async () => {
    const me = await createUser();
    const { storyId, mediaId, created } = await createStory(me.id, { text: ' Habari ', publish: false });
    expect(created).toMatchObject({ status: 'PROCESSING', media_to_process: [mediaId], replayed: false });
    expect(await stories(me.id, me.id)).toEqual([]);
    expect((await tray(me.id))[0]).toMatchObject({ author_id: me.id, is_me: true, story_count: 0, processing: true });

    await one('SELECT * FROM fn_complete_media_processing($1, 1080, 1920, $2, $3)', [mediaId, BLURHASH, JSON.stringify(variantsFor(me.id, mediaId))]);
    const row = await storyRow(storyId);
    expect(row.status).toBe('PUBLISHED');
    expect(row.text).toBe('Habari');
    expect(row.expires_at.getTime() - row.published_at.getTime()).toBe(86_400_000);
    expect((await tray(me.id))[0]).toMatchObject({ is_me: true, story_count: 1, unseen_count: 0, processing: false });
  });

  it('takes one video (BR-ST-01) and refuses post media, someone else’s and a second use', async () => {
    const [me, other] = [await createUser(), await createUser()];
    const { storyId } = await createStory(me.id, { video: true });
    const [item] = await stories(me.id, me.id);
    expect(item.story_id).toBe(storyId);
    expect(item.media).toMatchObject({ kind: 'VIDEO', durationMs: 15000 });
    expect(item.media.videoKey).toMatch(/video_720\.mp4$/);

    const postMedia = (await one(`SELECT * FROM fn_create_upload_intent($1, 'IMAGE', 'POST', 'image/jpeg', 2048)`, [me.id])).media_id;
    await expectJa(one('SELECT * FROM fn_create_story($1, $2, NULL, NULL, NULL)', [me.id, postMedia]), 'JA400', 'MEDIA_NOT_ATTACHABLE');
    const theirs = await storyUpload(other.id);
    await expectJa(one('SELECT * FROM fn_create_story($1, $2, NULL, NULL, NULL)', [me.id, theirs]), 'JA404', 'MEDIA_NOT_FOUND');
    const used = (await createStory(me.id)).mediaId;
    await expectJa(one('SELECT * FROM fn_create_story($1, $2, NULL, NULL, NULL)', [me.id, used]), 'JA400', 'MEDIA_NOT_ATTACHABLE');
    await expectJa(one('SELECT * FROM fn_create_story($1, $2, $3, NULL, NULL)', [me.id, await storyUpload(me.id), 'x'.repeat(201)]),
      'JA400', 'STORY_TEXT_TOO_LONG');
  });

  it('replays an Idempotency-Key repeat without a second story', async () => {
    const me = await createUser();
    const mediaId = await storyUpload(me.id);
    const requestHash = hash();
    const first = await one('SELECT * FROM fn_create_story($1, $2, NULL, $3, $4)', [me.id, mediaId, 'key-1', requestHash]);
    const again = await one('SELECT * FROM fn_create_story($1, $2, NULL, $3, $4)', [me.id, mediaId, 'key-1', requestHash]);
    expect(again).toMatchObject({ story_id: first.story_id, replayed: true, media_to_process: [] });
  });

  it('fails with its media', async () => {
    const me = await createUser();
    const { storyId, mediaId } = await createStory(me.id, { publish: false });
    await one('SELECT * FROM fn_fail_media_processing($1, $2)', [mediaId, 'not an image']);
    expect((await storyRow(storyId)).status).toBe('FAILED');
  });
});

describe('who sees a story (BR-ST-03, BR-ST-04)', () => {
  it('the tray: you first, then people you follow, unseen before seen', async () => {
    const [me, a, b, stranger] = [await createUser(), await createUser(), await createUser(), await createUser()];
    await follow(me.id, a.id);
    await follow(me.id, b.id);
    await createStory(me.id);
    const { storyId: aStory } = await createStory(a.id);
    await createStory(b.id);
    await createStory(stranger.id);
    await view(me.id, aStory);

    const rows = await tray(me.id);
    expect(rows.map((r) => r.author_id)).toEqual([me.id, b.id, a.id]);
    expect(rows[1]).toMatchObject({ story_count: 1, unseen_count: 1, author_username: b.username });
    expect(rows[2]).toMatchObject({ story_count: 1, unseen_count: 0 });
  });

  it('a private account’s stories only for approved followers; never across a block or from a suspended account', async () => {
    const [me, closed, blocker, suspended] = [await createUser(), await createUser(), await createUser(), await createUser()];
    await setPrivate(closed.id, true);
    const { storyId } = await createStory(closed.id);
    expect(await stories(me.id, closed.id)).toEqual([]);
    await expectJa(view(me.id, storyId), 'JA404', 'STORY_NOT_FOUND');
    await follow(me.id, closed.id);
    expect(await stories(me.id, closed.id)).toEqual([]);
    await one('SELECT * FROM fn_accept_follow_request($1, $2)', [closed.id, me.id]);
    expect(await stories(me.id, closed.id)).toHaveLength(1);
    expect((await tray(me.id)).map((r) => r.author_id)).toContain(closed.id);

    await follow(me.id, blocker.id);
    await createStory(blocker.id);
    await block(blocker.id, me.id);
    expect(await stories(me.id, blocker.id)).toEqual([]);
    expect((await tray(me.id)).map((r) => r.author_id)).not.toContain(blocker.id);

    await follow(me.id, suspended.id);
    await createStory(suspended.id);
    await setUserStatus(suspended.id, 'SUSPENDED');
    expect(await stories(me.id, suspended.id)).toEqual([]);
    expect((await tray(me.id)).map((r) => r.author_id)).not.toContain(suspended.id);
  });

  it('a public account’s stories for anyone, oldest first; counts only for the author', async () => {
    const [me, author] = [await createUser(), await createUser()];
    const first = await createStory(author.id, { text: 'one' });
    const second = await createStory(author.id, { text: 'two' });
    const rows = await stories(me.id, author.id);
    expect(rows.map((r) => r.story_id)).toEqual([first.storyId, second.storyId]);
    expect(rows[0]).toMatchObject({ text: 'one', view_count: null, like_count: null, viewed_by_me: false, author_username: author.username });
    expect(rows[0].media.feedKey).toMatch(/feed\.webp$/);
    expect((await stories(author.id, author.id))[0]).toMatchObject({ view_count: 0, like_count: 0 });
    // Not followed: it is in nobody's tray but the author's.
    expect((await tray(me.id)).map((r) => r.author_id)).not.toContain(author.id);
  });

  it('is gone for everyone once it has ended (BR-ST-02)', async () => {
    const [me, author] = [await createUser(), await createUser()];
    await follow(me.id, author.id);
    const { storyId } = await createStory(author.id);
    await endStory(storyId, '1 second');
    expect(await stories(me.id, author.id)).toEqual([]);
    expect(await stories(author.id, author.id)).toEqual([]);
    expect((await tray(me.id)).map((r) => r.author_id)).not.toContain(author.id);
    await expectJa(view(me.id, storyId), 'JA404', 'STORY_NOT_FOUND');
  });
});

describe('views and likes (BR-ST-05…07)', () => {
  it('a view counts once per person, never the author’s own', async () => {
    const [me, author] = [await createUser(), await createUser()];
    const { storyId } = await createStory(author.id);
    expect(await view(me.id, storyId)).toEqual({ view_count: 1, counted: true });
    expect(await view(me.id, storyId)).toEqual({ view_count: 1, counted: false });
    expect(await view(author.id, storyId)).toEqual({ view_count: 1, counted: false });
    expect((await stories(me.id, author.id))[0].viewed_by_me).toBe(true);
  });

  it('a like is idempotent, counts as a view, and does nothing on your own story', async () => {
    const [me, author] = [await createUser(), await createUser()];
    const { storyId } = await createStory(author.id);
    expect(await like(me.id, storyId)).toEqual({ liked: true, like_count: 1 });
    expect(await like(me.id, storyId)).toEqual({ liked: true, like_count: 1 });
    expect((await storyRow(storyId)).view_count).toBe(1);
    expect((await stories(me.id, author.id))[0]).toMatchObject({ viewed_by_me: true, liked_by_me: true });
    expect(await like(me.id, storyId, false)).toEqual({ liked: false, like_count: 0 });
    expect(await like(me.id, storyId, false)).toEqual({ liked: false, like_count: 0 });
    expect(await like(author.id, storyId)).toEqual({ liked: false, like_count: 0 });
  });

  it('only the author sees the viewers, latest first, hearts on likes, none across a block', async () => {
    const [author, a, b, c] = [await createUser(), await createUser(), await createUser(), await createUser()];
    const { storyId } = await createStory(author.id);
    await view(a.id, storyId);
    await like(b.id, storyId);
    await view(c.id, storyId);
    await block(author.id, c.id);

    const rows = await viewers(author.id, storyId);
    expect(rows.map((r) => [r.user_id, r.liked])).toEqual([[b.id, true], [a.id, false]]);
    await expectJa(viewers(a.id, storyId), 'JA404', 'STORY_NOT_FOUND');
  });
});

describe('fn_delete_story', () => {
  it('removes it at once for everyone and queues its media; idempotent; only yours', async () => {
    const [me, other] = [await createUser(), await createUser()];
    const { storyId, mediaId } = await createStory(me.id);
    await view(other.id, storyId);
    await expectJa(one('SELECT * FROM fn_delete_story($1, $2)', [other.id, storyId]), 'JA404', 'STORY_NOT_FOUND');
    await one('SELECT * FROM fn_delete_story($1, $2)', [me.id, storyId]);
    await one('SELECT * FROM fn_delete_story($1, $2)', [me.id, storyId]);

    expect(await stories(other.id, me.id)).toEqual([]);
    expect((await storyRow(storyId)).status).toBe('DELETED');
    expect(await q('SELECT 1 FROM story_views WHERE story_id = $1', [storyId], owner)).toHaveLength(0);
    expect((await one('SELECT status FROM media_assets WHERE id = $1', [mediaId], owner)).status).toBe('DELETED');
    expect(await q('SELECT 1 FROM pending_object_deletions WHERE object_key = $1', [`users/${me.id}/media/${mediaId}/`], owner)).toHaveLength(1);
  });
});

describe('reports and removal (BR-ST-08)', () => {
  it('a live story can be reported once; the admin sees it in the queue and removes it', async () => {
    const [me, author] = [await createUser(), await createUser()];
    const { storyId } = await createStory(author.id, { text: 'look' });
    const report = await one(`SELECT * FROM fn_submit_report($1, 'STORY', $2, 'SPAM', NULL)`, [me.id, storyId]);
    expect(report.created).toBe(true);
    expect((await one(`SELECT * FROM fn_submit_report($1, 'STORY', $2, 'SPAM', NULL)`, [me.id, storyId])))
      .toEqual({ report_id: report.report_id, created: false });
    await expectJa(one(`SELECT * FROM fn_submit_report($1, 'STORY', $2, 'SPAM', NULL)`, [author.id, storyId]), 'JA422', 'CANNOT_REPORT_SELF');

    const admin = await createAdmin();
    const queue = await q(`SELECT * FROM fn_admin_list_reports($1, NULL, 'STORY', NULL, NULL, 50)`, [admin]);
    expect(queue.find((r) => r.report_id === report.report_id)).toMatchObject({
      target_story_id: storyId, target_preview: 'look', reported_user_id: author.id, open_reports_on_target: 1,
    });
    const detail = await one('SELECT * FROM fn_admin_get_report($1, $2)', [admin, report.report_id]);
    expect(detail.target).toMatchObject({ storyId, status: 'PUBLISHED', text: 'look', kind: 'IMAGE' });
    expect(detail.target.feedKey).toMatch(/feed\.webp$/);

    await one('SELECT * FROM fn_admin_remove_story($1, $2, $3, $4)', [admin, storyId, 'spam story', report.report_id]);
    expect(await stories(me.id, author.id)).toEqual([]);
    expect((await storyRow(storyId)).status).toBe('HIDDEN');
    expect((await one('SELECT status FROM reports WHERE id = $1', [report.report_id], owner)).status).toBe('RESOLVED');
    expect(await one(`SELECT action, target_user_id FROM moderation_actions WHERE target_story_id = $1`, [storyId], owner))
      .toEqual({ action: 'REMOVE_STORY', target_user_id: author.id });
    await expectJa(one('SELECT * FROM fn_admin_remove_story($1, $2, $3)', [admin, storyId, 'again']), 'JA409', 'INVALID_STATE');
  });

  it('an ended story is not reportable', async () => {
    const [me, author] = [await createUser(), await createUser()];
    const { storyId } = await createStory(author.id);
    await endStory(storyId, '1 second');
    await expectJa(one(`SELECT * FROM fn_submit_report($1, 'STORY', $2, 'SPAM', NULL)`, [me.id, storyId]), 'JA404', 'STORY_NOT_FOUND');
  });
});

describe('fn_maint_expire_stories (BR-ST-02)', () => {
  it('deletes ended stories an hour on, with their views and media; keeps a reported one until the report closes', async () => {
    const [me, author] = [await createUser(), await createUser()];
    const ended = await createStory(author.id);
    const justEnded = await createStory(author.id);
    const reported = await createStory(author.id);
    await view(me.id, ended.storyId);
    const report = await one(`SELECT * FROM fn_submit_report($1, 'STORY', $2, 'SPAM', NULL)`, [me.id, reported.storyId]);
    await endStory(ended.storyId);
    await endStory(justEnded.storyId, '10 minutes');
    await endStory(reported.storyId);

    await drainExpiry();
    expect((await storyRow(ended.storyId)).status).toBe('DELETED');
    expect(await q('SELECT 1 FROM story_views WHERE story_id = $1', [ended.storyId], owner)).toHaveLength(0);
    expect((await one('SELECT status FROM media_assets WHERE id = $1', [ended.mediaId], owner)).status).toBe('DELETED');
    expect((await storyRow(justEnded.storyId)).status).toBe('PUBLISHED');
    expect((await storyRow(reported.storyId)).status).toBe('PUBLISHED');

    const admin = await createAdmin();
    await one(`SELECT * FROM fn_admin_update_report($1, $2, 'DISMISSED', 'not spam')`, [admin, report.report_id]);
    await drainExpiry();
    expect((await storyRow(reported.storyId)).status).toBe('DELETED');
  });
});

describe('account purge', () => {
  it('takes a purged viewer’s view and like off other people’s stories', async () => {
    const [viewer, author] = [await createUser(), await createUser()];
    const { storyId } = await createStory(author.id);
    await like(viewer.id, storyId);
    await one('SELECT * FROM fn_request_account_deletion($1)', [viewer.id]);
    await owner.query(`UPDATE users SET deletion_requested_at = now() - interval '31 days' WHERE id = $1`, [viewer.id]);
    while ((await one('SELECT processed FROM fn_maint_purge_deleted_accounts(500)')).processed > 0) { /* drain */ }
    expect(await storyRow(storyId)).toMatchObject({ view_count: 0, like_count: 0 });
  });
});
