// Increment K, stage K4.2 (BRS §6.3): Udaku rooms (BR-UD-01…11). Anyone starts a room; only the
// host posts (text, photos, one video, a poll); members join, react once, vote once, mute and
// read; pushes are coalesced to one per room per 10 minutes; blocks and bans hide a room; reports
// reach rooms and room posts; an admin hides a post, closes a room and gives the verified mark.
import { randomBytes } from 'node:crypto';
import {
  backdate, block, createAdmin, createUser, expectJa, hash, one, owner, q, type Row, setUserStatus, variantsFor, videoVariantsFor,
} from './helpers.ts';

const BLURHASH = 'LEHV6nWB2yk8pyo0adR*.7kCMdnj';

async function createRoom(hostId: string, opts: { name?: string; listed?: boolean; topic?: string } = {}): Promise<string> {
  const row = await one('SELECT * FROM fn_create_room($1, $2, $3, $4::room_topic, $5, NULL)',
    [hostId, opts.name ?? `Room ${randomBytes(3).toString('hex')}`, 'All the news', opts.topic ?? 'NEWS', opts.listed ?? true]);
  return row.room_id;
}

const post = (hostId: string, roomId: string, body = 'Habari!', kind = 'TEXT', media: string[] = [], options: string[] = []) =>
  one('SELECT * FROM fn_create_room_post($1, $2, $3::room_post_kind, $4, $5, $6, NULL, NULL)', [hostId, roomId, kind, body, media, options]);
const join = (viewer: string, room: string) => one('SELECT * FROM fn_join_room($1, $2)', [viewer, room]);
const leave = (viewer: string, room: string) => one('SELECT * FROM fn_leave_room($1, $2)', [viewer, room]);
const room = (viewer: string, id: string) => one('SELECT * FROM fn_get_room($1, $2)', [viewer, id]);
const posts = (viewer: string, id: string) => q('SELECT * FROM fn_get_room_posts($1, $2, NULL, 50)', [viewer, id]);
const mine = (viewer: string) => q('SELECT * FROM fn_get_my_rooms($1, NULL, NULL, 50)', [viewer]);
const discover = (viewer: string, topic: string | null = null, query: string | null = null) =>
  q('SELECT * FROM fn_get_rooms_to_join($1, $2::room_topic, $3, NULL, NULL, 50)', [viewer, topic, query]);
const react = (viewer: string, roomPost: string, reaction: string | null) =>
  one('SELECT * FROM fn_set_room_reaction($1, $2, $3::room_reaction)', [viewer, roomPost, reaction]);
const read = (viewer: string, id: string, upTo: string | null = null) => one('SELECT * FROM fn_mark_room_read($1, $2, $3)', [viewer, id, upTo]);
const pushRows = (roomPost: string) => q('SELECT * FROM fn_get_room_post_push($1)', [roomPost]);
const roomRow = (id: string) => one('SELECT * FROM rooms WHERE id = $1', [id], owner);

async function device(userId: string): Promise<void> {
  const id = `inst-${randomBytes(5).toString('hex')}`;
  await one(`SELECT * FROM fn_upsert_device_token($1, $2, $3, 'ANDROID', '1.0.1', 'en')`, [userId, id, `ExponentPushToken[${id}]`]);
}

async function roomUpload(userId: string, video = false): Promise<string> {
  const row = video
    ? await one(`SELECT * FROM fn_create_upload_intent($1, 'VIDEO', 'ROOM_POST', 'video/mp4', 4000000)`, [userId])
    : await one(`SELECT * FROM fn_create_upload_intent($1, 'IMAGE', 'ROOM_POST', 'image/jpeg', 2048)`, [userId]);
  return row.media_id;
}

describe('fn_create_room (BR-UD-01)', () => {
  it('makes the host its first member; names are unique per host; a photo is an AVATAR upload', async () => {
    const [host, other] = [await createUser(), await createUser()];
    const avatar = (await one(`SELECT * FROM fn_create_upload_intent($1, 'IMAGE', 'AVATAR', 'image/jpeg', 2048)`, [host.id])).media_id;
    const created = await one(`SELECT * FROM fn_create_room($1, ' Dar Gossip ', NULL, 'ENTERTAINMENT', false, $2)`, [host.id, avatar]);
    expect(created.avatar_to_process).toEqual([avatar]);
    expect(await room(host.id, created.room_id)).toMatchObject({
      name: 'Dar Gossip', topic: 'ENTERTAINMENT', is_listed: false, member_count: 1, is_host: true, is_member: true, closed: false,
    });
    expect((await mine(host.id)).map((r) => r.room_id)).toEqual([created.room_id]);

    await expectJa(one(`SELECT * FROM fn_create_room($1, 'dar gossip', NULL, 'NEWS', true, NULL)`, [host.id]), 'JA409', 'ROOM_NAME_TAKEN');
    await createRoom(other.id, { name: 'Dar Gossip' });
    await expectJa(one(`SELECT * FROM fn_create_room($1, 'x', NULL, 'NEWS', true, NULL)`, [host.id]), 'JA400', 'ROOM_NAME_INVALID');
    await expectJa(one(`SELECT * FROM fn_create_room($1, 'Used photo', NULL, 'NEWS', true, $2)`, [host.id, avatar]), 'JA400', 'MEDIA_NOT_ATTACHABLE');
  });

  it('the host edits it, but not while it is closed; someone else cannot', async () => {
    const [host, other] = [await createUser(), await createUser()];
    const id = await createRoom(host.id);
    await one('SELECT * FROM fn_update_room($1, $2, $3)', [host.id, id, JSON.stringify({ name: 'Renamed', about: '', isListed: false, topic: 'MUSIC' })]);
    expect(await roomRow(id)).toMatchObject({ name: 'Renamed', about: null, is_listed: false, topic: 'MUSIC' });
    await join(other.id, id);
    await expectJa(one('SELECT * FROM fn_update_room($1, $2, $3)', [other.id, id, '{"name":"Mine"}']), 'JA403', 'NOT_ROOM_HOST');
    await one(`SELECT * FROM fn_admin_set_room_closed($1, $2, true, 'Spam room', NULL)`, [await createAdmin(), id]);
    await expectJa(one('SELECT * FROM fn_update_room($1, $2, $3)', [host.id, id, '{"name":"Again"}']), 'JA409', 'ROOM_CLOSED');
  });
});

describe('membership (BR-UD-03, BR-UD-06, BR-UD-07)', () => {
  it('join, leave and rejoin keep the count and the read mark; the host cannot leave', async () => {
    const [host, a] = [await createUser(), await createUser()];
    const id = await createRoom(host.id);
    const first = await post(host.id, id, 'before you came');
    expect(await join(a.id, id)).toMatchObject({ joined: true, member_count: 2 });
    expect(await join(a.id, id)).toMatchObject({ member_count: 2 });
    expect((await room(a.id, id)).unread_count).toBe(0);

    await post(host.id, id, 'one');
    await post(host.id, id, 'two');
    expect((await room(a.id, id)).unread_count).toBe(2);
    expect(await leave(a.id, id)).toMatchObject({ joined: false, member_count: 1 });
    expect(await mine(a.id)).toEqual([]);
    expect(await join(a.id, id)).toMatchObject({ member_count: 2 });
    expect((await room(a.id, id)).unread_count).toBe(2);
    expect(first.published).toBe(true);
    await expectJa(leave(host.id, id), 'JA422', 'HOST_CANNOT_LEAVE');
  });

  it('Rooms to join: listed, open, not joined, most members first, by topic and name', async () => {
    const [me, h1, h2, h3, x] = [await createUser(), await createUser(), await createUser(), await createUser(), await createUser()];
    const tag = randomBytes(3).toString('hex');
    const big = await createRoom(h1.id, { name: `Big ${tag}`, topic: 'SPORTS' });
    const small = await createRoom(h2.id, { name: `Small ${tag}`, topic: 'SPORTS' });
    await createRoom(h3.id, { name: `Hidden ${tag}`, listed: false, topic: 'SPORTS' });
    await join(x.id, big);
    const found = (await discover(me.id, 'SPORTS', tag)).map((r) => r.room_id);
    expect(found).toEqual([big, small]);
    await join(me.id, big);
    expect((await discover(me.id, null, tag)).map((r) => r.room_id)).toEqual([small]);
    expect(await discover(me.id, 'MUSIC', tag)).toEqual([]);
  });

  it('Your rooms: latest post first, with its preview and unread; read moves forward and counts views', async () => {
    const [host1, host2, me] = [await createUser(), await createUser(), await createUser()];
    const r1 = await createRoom(host1.id);
    const r2 = await createRoom(host2.id);
    await join(me.id, r1);
    await join(me.id, r2);
    const p1 = await post(host1.id, r1, 'first');
    await post(host2.id, r2, 'second');
    const rows = await mine(me.id);
    expect(rows.map((r) => r.room_id)).toEqual([r2, r1]);
    expect(rows[0]).toMatchObject({ last_post_preview: 'second', last_post_kind: 'TEXT', unread_count: 1, is_host: false });
    expect(await one('SELECT * FROM fn_get_udaku_counts($1)', [me.id])).toEqual({ unread_rooms: 2 });

    expect(await read(me.id, r1)).toMatchObject({ read_up_to: p1.room_post_id, unread_count: 0 });
    expect(await read(me.id, r1)).toMatchObject({ read_up_to: p1.room_post_id });
    const [seen] = await posts(me.id, r1);
    expect(seen.view_count).toBe(1);
    await one('SELECT * FROM fn_set_room_muted($1, $2, true)', [me.id, r2]);
    expect(await one('SELECT * FROM fn_get_udaku_counts($1)', [me.id])).toEqual({ unread_rooms: 0 });
  });
});

describe('posts (BR-UD-02, BR-UD-05)', () => {
  it('only the host posts; text at once, photos once their media is READY, one video', async () => {
    const [host, member] = [await createUser(), await createUser()];
    const id = await createRoom(host.id);
    await join(member.id, id);
    await expectJa(post(member.id, id, 'me too'), 'JA403', 'NOT_ROOM_HOST');

    const photos = [await roomUpload(host.id), await roomUpload(host.id)];
    const created = await post(host.id, id, 'look', 'PHOTO', photos);
    expect(created).toMatchObject({ status: 'PROCESSING', published: false, media_to_process: photos });
    expect(await posts(member.id, id)).toEqual([]);
    expect((await posts(host.id, id))[0]).toMatchObject({ status: 'PROCESSING' });
    const first = await one('SELECT * FROM fn_complete_media_processing($1, 1080, 1350, $2, $3)',
      [photos[0], BLURHASH, JSON.stringify(variantsFor(host.id, photos[0]))]);
    expect(first).toMatchObject({ room_post_id: created.room_post_id, room_post_published: false });
    const second = await one('SELECT * FROM fn_complete_media_processing($1, 1080, 1350, $2, $3)',
      [photos[1], BLURHASH, JSON.stringify(variantsFor(host.id, photos[1]))]);
    expect(second.room_post_published).toBe(true);
    const [shown] = await posts(member.id, id);
    expect(shown).toMatchObject({ kind: 'PHOTO', body: 'look', status: 'PUBLISHED' });
    expect(shown.media.map((m: Row) => m.id)).toEqual(photos);
    expect((await roomRow(id)).post_count).toBe(1);

    const video = await roomUpload(host.id, true);
    await post(host.id, id, null as unknown as string, 'VIDEO', [video]);
    await one('SELECT * FROM fn_complete_media_processing($1, 720, 1280, $2, $3, 20000)',
      [video, BLURHASH, JSON.stringify(videoVariantsFor(host.id, video))]);
    expect((await posts(member.id, id))[0].media[0]).toMatchObject({ kind: 'VIDEO', durationMs: 20000 });

    await expectJa(post(host.id, id, 'two videos', 'VIDEO', [await roomUpload(host.id, true), await roomUpload(host.id, true)]),
      'JA400', 'ROOM_POST_INVALID');
    await expectJa(post(host.id, id, 'post media', 'PHOTO', [(await one(`SELECT * FROM fn_create_upload_intent($1, 'IMAGE', 'POST', 'image/jpeg', 2048)`, [host.id])).media_id]),
      'JA400', 'MEDIA_NOT_ATTACHABLE');
    await expectJa(post(host.id, id, null as unknown as string), 'JA400', 'ROOM_POST_INVALID');
  });

  it('a failed photo fails its post; the host deletes a post and its media is queued', async () => {
    const host = await createUser();
    const id = await createRoom(host.id);
    const photo = await roomUpload(host.id);
    const created = await post(host.id, id, null as unknown as string, 'PHOTO', [photo]);
    await one('SELECT * FROM fn_fail_media_processing($1, $2)', [photo, 'not an image']);
    expect((await posts(host.id, id))[0]).toMatchObject({ status: 'FAILED' });

    const text = await post(host.id, id, 'bye');
    expect(await one('SELECT * FROM fn_delete_room_post($1, $2)', [host.id, text.room_post_id])).toMatchObject({ status: 'DELETED' });
    await one('SELECT * FROM fn_delete_room_post($1, $2)', [host.id, created.room_post_id]);
    expect(await posts(host.id, id)).toEqual([]);
    expect((await roomRow(id)).post_count).toBe(0);
    expect(await q(`SELECT 1 FROM pending_object_deletions WHERE object_key LIKE '%' || $1 || '%'`, [photo], owner)).toHaveLength(1);
    await expectJa(one('SELECT * FROM fn_delete_room_post($1, $2)', [host.id, text.room_post_id]), 'JA404', 'ROOM_POST_NOT_FOUND');
  });

  it('a poll: 2–4 distinct options; one vote each; results once you voted, and to the host', async () => {
    const [host, a, b, outsider] = [await createUser(), await createUser(), await createUser(), await createUser()];
    const id = await createRoom(host.id);
    await join(a.id, id);
    await join(b.id, id);
    await expectJa(post(host.id, id, 'Which?', 'POLL', [], ['Yes']), 'JA400', 'POLL_OPTIONS_INVALID');
    await expectJa(post(host.id, id, 'Which?', 'POLL', [], ['Yes', 'yes']), 'JA400', 'POLL_OPTIONS_INVALID');
    const poll = await post(host.id, id, 'Who wins?', 'POLL', [], [' Simba ', 'Yanga', 'Azam']);

    const before = (await posts(a.id, id))[0].poll;
    expect(before.myOptionId).toBeNull();
    expect(before.options.map((o: Row) => [o.label, o.voteCount])).toEqual([['Simba', null], ['Yanga', null], ['Azam', null]]);
    const yanga = before.options[1].id;
    const voted = await one('SELECT * FROM fn_vote_room_poll($1, $2, $3)', [a.id, poll.room_post_id, yanga]);
    expect(voted.poll).toMatchObject({ myOptionId: yanga, voteCount: 1 });
    expect(voted.poll.options[1].voteCount).toBe(1);
    await expectJa(one('SELECT * FROM fn_vote_room_poll($1, $2, $3)', [a.id, poll.room_post_id, before.options[0].id]), 'JA409', 'ALREADY_VOTED');
    await expectJa(one('SELECT * FROM fn_vote_room_poll($1, $2, $3)', [outsider.id, poll.room_post_id, yanga]), 'JA403', 'NOT_A_MEMBER');
    expect((await posts(b.id, id))[0].poll.voteCount).toBeNull();
    expect((await posts(host.id, id))[0].poll.voteCount).toBe(1);
  });
});

describe('reactions (BR-UD-04)', () => {
  it('one per member, changeable and removable; counts follow; non-members cannot', async () => {
    const [host, a, b, outsider] = [await createUser(), await createUser(), await createUser(), await createUser()];
    const id = await createRoom(host.id);
    await join(a.id, id);
    await join(b.id, id);
    const p = (await post(host.id, id)).room_post_id;

    expect(await react(a.id, p, 'LOVE')).toMatchObject({ my_reaction: 'LOVE', reaction_count: 1, reaction_counts: { LOVE: 1 } });
    expect(await react(b.id, p, 'LOVE')).toMatchObject({ reaction_count: 2, reaction_counts: { LOVE: 2 } });
    expect(await react(a.id, p, 'FIRE')).toMatchObject({ reaction_count: 2, reaction_counts: { LOVE: 1, FIRE: 1 } });
    expect(await react(a.id, p, 'FIRE')).toMatchObject({ reaction_count: 2 });
    expect(await react(b.id, p, null)).toMatchObject({ my_reaction: null, reaction_count: 1, reaction_counts: { FIRE: 1 } });
    expect((await posts(a.id, id))[0].my_reaction).toBe('FIRE');
    await expectJa(react(outsider.id, p, 'CLAP'), 'JA403', 'NOT_A_MEMBER');
  });
});

describe('who sees a room (BR-UD-03, BR-UD-10)', () => {
  it('unlisted opens by link; a block either way or a suspended host hides it; a ban removes and hides it', async () => {
    const [host, a, b, c] = [await createUser(), await createUser(), await createUser(), await createUser()];
    const id = await createRoom(host.id, { listed: false });
    expect((await room(a.id, id)).is_member).toBe(false);
    await join(a.id, id);
    await join(b.id, id);
    await join(c.id, id);

    await block(a.id, host.id);
    await expectJa(room(a.id, id), 'JA404', 'ROOM_NOT_FOUND');
    expect(await mine(a.id)).toEqual([]);

    expect(await one(`SELECT * FROM fn_set_room_member($1, $2, $3, 'BAN')`, [host.id, id, b.id])).toMatchObject({ is_member: false, banned: true });
    await expectJa(room(b.id, id), 'JA404', 'ROOM_NOT_FOUND');
    await expectJa(join(b.id, id), 'JA404', 'ROOM_NOT_FOUND');
    const banned = await q('SELECT * FROM fn_get_room_members($1, $2, true, NULL, NULL, 20)', [host.id, id]);
    expect(banned.map((m) => m.user_id)).toEqual([b.id]);
    await one(`SELECT * FROM fn_set_room_member($1, $2, $3, 'UNBAN')`, [host.id, id, b.id]);
    expect((await join(b.id, id)).joined).toBe(true);

    await one(`SELECT * FROM fn_set_room_member($1, $2, $3, 'REMOVE')`, [host.id, id, c.id]);
    expect((await room(c.id, id)).is_member).toBe(false);
    await expectJa(one(`SELECT * FROM fn_set_room_member($1, $2, $3, 'BAN')`, [host.id, id, host.id]), 'JA422', 'CANNOT_REMOVE_HOST');
    await expectJa(one('SELECT * FROM fn_get_room_members($1, $2, false, NULL, NULL, 20)', [b.id, id]), 'JA403', 'NOT_ROOM_HOST');

    await setUserStatus(host.id, 'SUSPENDED');
    await expectJa(room(b.id, id), 'JA404', 'ROOM_NOT_FOUND');
  });

  it('a deleted room is gone for everyone and its media is queued', async () => {
    const [host, a] = [await createUser(), await createUser()];
    const id = await createRoom(host.id);
    await join(a.id, id);
    const photo = await roomUpload(host.id);
    await post(host.id, id, null as unknown as string, 'PHOTO', [photo]);
    await one('SELECT * FROM fn_delete_room($1, $2)', [host.id, id]);
    await expectJa(room(a.id, id), 'JA404', 'ROOM_NOT_FOUND');
    expect(await mine(host.id)).toEqual([]);
    expect(await q(`SELECT 1 FROM pending_object_deletions WHERE object_key LIKE '%' || $1 || '%'`, [photo], owner)).toHaveLength(1);
  });
});

describe('fn_get_room_post_push (BR-UD-06)', () => {
  it('members who have not muted or read it, at most once per room per 10 minutes', async () => {
    const [host, a, muted, blocker] = [await createUser(), await createUser(), await createUser(), await createUser()];
    for (const u of [host, a, muted, blocker]) await device(u.id);
    const id = await createRoom(host.id);
    for (const u of [a, muted, blocker]) await join(u.id, id);
    await one('SELECT * FROM fn_set_room_muted($1, $2, true)', [muted.id, id]);
    await block(blocker.id, host.id);

    const first = await post(host.id, id, 'Breaking news');
    const rows = await pushRows(first.room_post_id);
    expect(rows.map((r) => r.recipient_id)).toEqual([a.id]);
    expect(rows[0]).toMatchObject({ room_id: id, kind: 'TEXT', body: 'Breaking news' });
    expect(await pushRows(first.room_post_id)).toEqual([]);

    const second = await post(host.id, id, 'More news');
    expect(await pushRows(second.room_post_id)).toEqual([]);
    await backdate(`UPDATE room_members SET last_pushed_at = now() - interval '11 minutes' WHERE room_id = $1`, [id]);
    expect((await pushRows(second.room_post_id)).map((r) => r.recipient_id)).toEqual([a.id]);

    const third = await post(host.id, id, 'Seen already');
    await backdate(`UPDATE room_members SET last_pushed_at = NULL WHERE room_id = $1`, [id]);
    await read(a.id, id);
    expect(await pushRows(third.room_post_id)).toEqual([]);
  });
});

describe('reports and the admin portal (BR-UD-09, BR-UD-11)', () => {
  it('a room and a room post can be reported; the queue and the report page show them', async () => {
    const [host, a] = [await createUser(), await createUser()];
    const id = await createRoom(host.id, { name: `Rumours ${randomBytes(2).toString('hex')}` });
    const p = (await post(host.id, id, 'a nasty rumour')).room_post_id;
    const onRoom = await one(`SELECT * FROM fn_submit_report($1, 'ROOM', $2, 'HARASSMENT', NULL)`, [a.id, id]);
    const onPost = await one(`SELECT * FROM fn_submit_report($1, 'ROOM_POST', $2, 'FALSE_INFORMATION', NULL)`, [a.id, p]);
    expect((await one(`SELECT * FROM fn_submit_report($1, 'ROOM_POST', $2, 'SPAM', NULL)`, [a.id, p])).created).toBe(false);
    await expectJa(one(`SELECT * FROM fn_submit_report($1, 'ROOM', $2, 'SPAM', NULL)`, [host.id, id]), 'JA422', 'CANNOT_REPORT_SELF');

    const admin = await createAdmin();
    const queue = await q(`SELECT * FROM fn_admin_list_reports($1, NULL, NULL, NULL, NULL, 50)`, [admin]);
    expect(queue.find((r) => r.report_id === onPost.report_id)).toMatchObject({
      target_room_post_id: p, target_preview: 'a nasty rumour', reported_user_id: host.id,
    });
    expect(queue.find((r) => r.report_id === onRoom.report_id)).toMatchObject({ target_room_id: id });
    const detail = await one('SELECT * FROM fn_admin_get_report($1, $2)', [admin, onPost.report_id]);
    expect(detail.target).toMatchObject({ roomPostId: p, roomId: id, body: 'a nasty rumour', status: 'PUBLISHED' });

    const listed = await q(`SELECT * FROM fn_admin_list_rooms($1, $2, NULL, NULL, NULL, 20)`, [admin, 'rumours']);
    expect(listed.find((r) => r.room_id === id)).toMatchObject({ open_reports: 2, host_username: host.username });
  });

  it('hide a post (the host sees why), close a room, verify a room and an account', async () => {
    const [host, a] = [await createUser(), await createUser()];
    const id = await createRoom(host.id);
    await join(a.id, id);
    const p = (await post(host.id, id, 'too far')).room_post_id;
    const admin = await createAdmin();

    await one(`SELECT * FROM fn_admin_set_room_post_hidden($1, $2, true, 'Harassment', NULL)`, [admin, p]);
    expect(await posts(a.id, id)).toEqual([]);
    expect((await posts(host.id, id))[0]).toMatchObject({ status: 'HIDDEN', hidden_reason: 'Harassment' });
    await expectJa(react(a.id, p, 'LOVE'), 'JA404', 'ROOM_POST_NOT_FOUND');
    await one(`SELECT * FROM fn_admin_set_room_post_hidden($1, $2, false, 'Fine after all', NULL)`, [admin, p]);
    expect(await posts(a.id, id)).toHaveLength(1);

    await one(`SELECT * FROM fn_admin_set_room_closed($1, $2, true, 'Spreading rumours', NULL)`, [admin, id]);
    expect(await room(a.id, id)).toMatchObject({ closed: true, closed_reason: null, unread_count: 0 });
    expect(await room(host.id, id)).toMatchObject({ closed: true, closed_reason: 'Spreading rumours' });
    expect(await posts(a.id, id)).toEqual([]);
    await expectJa(join((await createUser()).id, id), 'JA409', 'ROOM_CLOSED');
    await expectJa(one(`SELECT * FROM fn_admin_set_room_closed($1, $2, true, 'Again', NULL)`, [admin, id]), 'JA409', 'INVALID_STATE');
    await one(`SELECT * FROM fn_admin_set_room_closed($1, $2, false, 'Appeal accepted', NULL)`, [admin, id]);
    expect((await room(a.id, id)).closed).toBe(false);

    await one(`SELECT * FROM fn_admin_set_room_verified($1, $2, true, 'Official club')`, [admin, id]);
    await one(`SELECT * FROM fn_admin_set_user_verified($1, $2, true, 'Known journalist')`, [admin, host.id]);
    expect(await room(a.id, id)).toMatchObject({ is_verified: true, host_is_verified: true });
    expect((await one('SELECT * FROM fn_get_profile($1, $2)', [a.id, host.username])).is_verified).toBe(true);
    expect((await one('SELECT * FROM fn_admin_get_user($1, $2)', [admin, host.id])).is_verified).toBe(true);
    const page = await one('SELECT * FROM fn_admin_get_room($1, $2)', [admin, id]);
    expect(page.moderation_history.map((m: Row) => m.action)).toEqual(['VERIFY_ROOM', 'REOPEN_ROOM', 'CLOSE_ROOM', 'UNHIDE_ROOM_POST', 'HIDE_ROOM_POST']);
    expect(page.posts[0]).toMatchObject({ roomPostId: p, status: 'PUBLISHED' });
  });
});

describe('account purge', () => {
  it('takes a purged member out of others’ rooms, with their reactions and votes; their own rooms go with them', async () => {
    const [host, leaver, stays] = [await createUser(), await createUser(), await createUser()];
    const id = await createRoom(host.id);
    const own = await createRoom(leaver.id);
    await join(leaver.id, id);
    await join(stays.id, id);
    const p = (await post(host.id, id)).room_post_id;
    const poll = await post(host.id, id, 'Q?', 'POLL', [], ['A', 'B']);
    const optionA = (await posts(leaver.id, id))[0].poll.options[0].id;
    await react(leaver.id, p, 'WOW');
    await react(stays.id, p, 'SAD');
    await one('SELECT * FROM fn_vote_room_poll($1, $2, $3)', [leaver.id, poll.room_post_id, optionA]);

    await one('SELECT * FROM fn_request_account_deletion($1)', [leaver.id]);
    await owner.query(`UPDATE users SET deletion_requested_at = now() - interval '31 days' WHERE id = $1`, [leaver.id]);
    while ((await one('SELECT processed FROM fn_maint_purge_deleted_accounts(500)')).processed > 0) { /* drain */ }

    expect((await roomRow(id)).member_count).toBe(2);
    expect(await one('SELECT reaction_count, reaction_counts, vote_count FROM room_posts WHERE id = $1', [p], owner))
      .toEqual({ reaction_count: 1, reaction_counts: { SAD: 1 }, vote_count: 0 });
    expect((await one('SELECT vote_count FROM room_posts WHERE id = $1', [poll.room_post_id], owner)).vote_count).toBe(0);
    expect(await q('SELECT 1 FROM rooms WHERE id = $1', [own], owner)).toHaveLength(0);
  });
});

describe('fn_create_room_post idempotency', () => {
  it('replays a repeat with the same key without a second post or push', async () => {
    const host = await createUser();
    const id = await createRoom(host.id);
    const h = hash();
    const first = await one(`SELECT * FROM fn_create_room_post($1, $2, 'TEXT', 'once', NULL, NULL, 'k-1', $3)`, [host.id, id, h]);
    const again = await one(`SELECT * FROM fn_create_room_post($1, $2, 'TEXT', 'once', NULL, NULL, 'k-1', $3)`, [host.id, id, h]);
    expect(again).toMatchObject({ room_post_id: first.room_post_id, replayed: true, published: false });
    expect((await roomRow(id)).post_count).toBe(1);
  });
});
