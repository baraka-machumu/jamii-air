// Increment K, stage K5.2 (BRS §6.3): one-to-one chat (BR-CH-01…10). One conversation per pair;
// a first message from someone not followed is a request, and only one may be sent before it is
// accepted; a resend with the same client id is the same message; read and delivered marks; delete
// for everyone; mute and clear for yourself; blocks; reports with ten messages of context.
import { randomBytes } from 'node:crypto';
import {
  block, createAdmin, createPost, createUser, expectJa, follow, one, owner, q, type Row, variantsFor,
} from './helpers.ts';

const cid = () => `c-${randomBytes(6).toString('hex')}`;

const send = (from: string, to: string, body = 'Habari', opts: { kind?: string; clientId?: string; media?: string; post?: string; story?: string } = {}) =>
  one('SELECT * FROM fn_send_message($1, $2, $3, $4::message_kind, $5, $6, $7, $8)',
    [from, to, opts.clientId ?? cid(), opts.kind ?? 'TEXT', body, opts.media ?? null, opts.post ?? null, opts.story ?? null]);

const list = (viewer: string, filter = 'ALL') => q('SELECT * FROM fn_get_conversations($1, $2, NULL, NULL, 50)', [viewer, filter]);
const head = (viewer: string, other: string) => one('SELECT * FROM fn_get_conversation_with($1, $2, NULL)', [viewer, other]);
const messages = (viewer: string, conv: string) => q('SELECT * FROM fn_get_messages($1, $2, NULL, 50)', [viewer, conv]);
const counts = (viewer: string) => one('SELECT * FROM fn_get_chat_counts($1)', [viewer]);
const pushRows = (message: string) => q('SELECT * FROM fn_get_message_push($1)', [message]);

async function withDevice(userId: string): Promise<void> {
  await one(`SELECT * FROM fn_upsert_device_token($1, $2, $3, 'ANDROID', '1.0.1', 'en')`,
    [userId, `inst-${randomBytes(4).toString('hex')}`, `ExponentPushToken[${randomBytes(8).toString('hex')}]`]);
}

describe('fn_send_message (BR-CH-01, 04, 10)', () => {
  it('starts one conversation per pair; a followed sender lands in Chats', async () => {
    const [me, friend] = [await createUser(), await createUser()];
    await follow(friend.id, me.id);
    const first = await send(me.id, friend.id, ' Mambo ');
    expect(first).toMatchObject({ replayed: false, recipient_state: 'ACTIVE', recipient_muted: false });
    const second = await send(friend.id, me.id, 'Poa');
    expect(second.conversation_id).toBe(first.conversation_id);

    const [row] = await list(friend.id);
    expect(row).toMatchObject({ conversation_id: first.conversation_id, other_id: me.id, unread_count: 0, last_body: 'Poa', last_sender_id: friend.id });
    expect((await list(me.id))[0]).toMatchObject({ unread_count: 1, last_body: 'Poa' });
    expect((await messages(me.id, first.conversation_id)).map((m) => m.body)).toEqual(['Poa', 'Mambo']);
  });

  it('a stranger’s first message is a request: one message only until accepted (Q-K8)', async () => {
    const [stranger, me] = [await createUser(), await createUser()];
    const first = await send(stranger.id, me.id, 'Hello');
    expect(first.recipient_state).toBe('REQUESTED');
    await expectJa(send(stranger.id, me.id, 'Again'), 'JA403', 'MESSAGE_REQUEST_PENDING');
    expect(await list(me.id)).toEqual([]);
    expect((await list(me.id, 'REQUESTS'))[0]).toMatchObject({ other_id: stranger.id, my_state: 'REQUESTED' });
    expect(await counts(me.id)).toEqual({ unread_chats: 0, requests: 1 });
    expect(await head(stranger.id, me.id)).toMatchObject({ can_send: false, their_state: 'REQUESTED', their_read_up_to: null });

    // The recipient reads it: the sender still sees no read state.
    await one('SELECT * FROM fn_mark_conversation_read($1, $2, NULL)', [me.id, first.conversation_id]);
    expect((await head(stranger.id, me.id)).their_read_up_to).toBeNull();

    expect(await one('SELECT * FROM fn_answer_message_request($1, $2, true)', [me.id, first.conversation_id]))
      .toEqual({ other_id: stranger.id, state: 'ACTIVE', changed: true });
    expect(await head(stranger.id, me.id)).toMatchObject({ can_send: true, their_read_up_to: first.message_id });
    await send(stranger.id, me.id, 'Thanks');
  });

  it('replying from Requests accepts; deleting the request hides it and still lets nobody in', async () => {
    const [a, b, c] = [await createUser(), await createUser(), await createUser()];
    const ab = await send(a.id, b.id, 'Hi b');
    await send(b.id, a.id, 'Hi a');
    expect((await list(b.id)).map((r) => r.other_id)).toEqual([a.id]);

    const cb = await send(c.id, b.id, 'Hi from c');
    expect(await one('SELECT * FROM fn_answer_message_request($1, $2, false)', [b.id, cb.conversation_id]))
      .toEqual({ other_id: c.id, state: 'DECLINED', changed: true });
    expect(await list(b.id, 'REQUESTS')).toEqual([]);
    await expectJa(send(c.id, b.id, 'Please'), 'JA403', 'MESSAGE_REQUEST_PENDING');
    expect(ab.recipient_state).toBe('REQUESTED');
  });

  it('a resend with the same client id is the same message', async () => {
    const [a, b] = [await createUser(), await createUser()];
    const clientId = cid();
    const first = await send(a.id, b.id, 'Once', { clientId });
    const again = await send(a.id, b.id, 'Once', { clientId });
    expect(again).toMatchObject({ message_id: first.message_id, replayed: true });
    expect(await messages(a.id, first.conversation_id)).toHaveLength(1);
  });

  it('refuses yourself, an empty or too long message, a block either way, and a suspended recipient', async () => {
    const [a, b, c] = [await createUser(), await createUser(), await createUser()];
    await expectJa(send(a.id, a.id), 'JA422', 'CANNOT_MESSAGE_SELF');
    await expectJa(send(a.id, b.id, '   '), 'JA400', 'MESSAGE_EMPTY');
    await expectJa(send(a.id, b.id, 'x'.repeat(2001)), 'JA400', 'MESSAGE_TOO_LONG');
    const conv = await send(a.id, b.id, 'before');
    await block(b.id, a.id);
    await expectJa(send(a.id, b.id, 'after'), 'JA403', 'BLOCKED');
    expect(await list(a.id)).toEqual([]);
    expect(await list(b.id, 'REQUESTS')).toEqual([]);
    expect(await messages(a.id, conv.conversation_id)).toHaveLength(1);
    await owner.query(`UPDATE users SET status = 'SUSPENDED', suspended_at = now() WHERE id = $1`, [c.id]);
    await expectJa(send(a.id, c.id), 'JA404', 'USER_NOT_FOUND');
  });

  it('shares a visible post, replies to the recipient’s live story, and sends a private photo', async () => {
    const [a, b] = [await createUser(), await createUser()];
    await follow(b.id, a.id);
    const post = await createPost(b.id, { caption: 'Sokoni' });
    const shared = await send(a.id, b.id, '', { kind: 'POST', post });
    const storyMedia = (await one(`SELECT * FROM fn_create_upload_intent($1, 'IMAGE', 'STORY', 'image/jpeg', 2048)`, [b.id])).media_id;
    const story = (await one('SELECT * FROM fn_create_story($1, $2, NULL, NULL, NULL)', [b.id, storyMedia])).story_id;
    await one('SELECT * FROM fn_complete_media_processing($1, 1080, 1920, $2, $3)', [storyMedia, 'LEHV6nWB2yk8pyo0adR*.7kCMdnj', JSON.stringify(variantsFor(b.id, storyMedia))]);
    await send(a.id, b.id, 'Nice!', { kind: 'STORY_REPLY', story });
    await expectJa(send(b.id, a.id, 'Mine?', { kind: 'STORY_REPLY', story }), 'JA404', 'STORY_NOT_FOUND');

    const photo = (await one(`SELECT * FROM fn_create_upload_intent($1, 'IMAGE', 'MESSAGE', 'image/jpeg', 2048)`, [a.id])).media_id;
    const sent = await send(a.id, b.id, '', { kind: 'PHOTO', media: photo });
    expect(sent.media_to_process).toEqual([photo]);
    await one('SELECT * FROM fn_complete_media_processing($1, 1080, 1350, $2, $3)', [photo, 'LEHV6nWB2yk8pyo0adR*.7kCMdnj', JSON.stringify(variantsFor(a.id, photo))]);

    const rows = await messages(b.id, shared.conversation_id);
    expect(rows.map((m) => m.kind)).toEqual(['PHOTO', 'STORY_REPLY', 'POST']);
    expect(rows[0].media).toMatchObject({ id: photo, status: 'READY' });
    expect(rows[1].ref_story).toMatchObject({ storyId: story, available: true });
    expect(rows[2].ref_post).toMatchObject({ postId: post, available: true, caption: 'Sokoni', authorUsername: b.username });
    const postMedia = (await one(`SELECT * FROM fn_create_upload_intent($1, 'IMAGE', 'POST', 'image/jpeg', 2048)`, [a.id])).media_id;
    await expectJa(send(a.id, b.id, '', { kind: 'PHOTO', media: postMedia }), 'JA400', 'MEDIA_NOT_ATTACHABLE');
  });
});

describe('read, delivered, delete, mute, clear (BR-CH-03, 07)', () => {
  it('read and delivered marks move forward only and count unread', async () => {
    const [a, b] = [await createUser(), await createUser()];
    await follow(b.id, a.id);
    const m1 = await send(a.id, b.id, 'one');
    const m2 = await send(a.id, b.id, 'two');
    expect((await list(b.id))[0].unread_count).toBe(2);

    const delivered = await q('SELECT * FROM fn_mark_messages_delivered($1)', [b.id]);
    expect(delivered).toEqual([{ conversation_id: m1.conversation_id, other_id: a.id, delivered_up_to: m2.message_id }]);
    expect(await q('SELECT * FROM fn_mark_messages_delivered($1)', [b.id])).toEqual([]);

    expect(await one('SELECT * FROM fn_mark_conversation_read($1, $2, $3)', [b.id, m1.conversation_id, m1.message_id]))
      .toMatchObject({ other_id: a.id, read_up_to: m1.message_id, changed: true });
    expect((await list(b.id))[0].unread_count).toBe(1);
    await one('SELECT * FROM fn_mark_conversation_read($1, $2, NULL)', [b.id, m1.conversation_id]);
    expect((await list(a.id))[0]).toMatchObject({ their_read_up_to: m2.message_id, their_delivered_up_to: m2.message_id });
    expect((await one('SELECT * FROM fn_mark_conversation_read($1, $2, $3)', [b.id, m1.conversation_id, m1.message_id])).read_up_to).toBe(m2.message_id);
    const outsider = await createUser();
    await expectJa(one('SELECT * FROM fn_mark_conversation_read($1, $2, NULL)', [outsider.id, m1.conversation_id]), 'JA404', 'CONVERSATION_NOT_FOUND');
  });

  it('a sender deletes their message for both; nobody else can', async () => {
    const [a, b] = [await createUser(), await createUser()];
    const m = await send(a.id, b.id, 'oops');
    await expectJa(one('SELECT * FROM fn_delete_message($1, $2)', [b.id, m.message_id]), 'JA404', 'MESSAGE_NOT_FOUND');
    expect(await one('SELECT * FROM fn_delete_message($1, $2)', [a.id, m.message_id])).toEqual({ conversation_id: m.conversation_id, other_id: b.id, changed: true });
    expect((await one('SELECT * FROM fn_delete_message($1, $2)', [a.id, m.message_id])).changed).toBe(false);
    expect((await messages(b.id, m.conversation_id))[0]).toMatchObject({ deleted: true, body: null });
    expect((await list(b.id, 'REQUESTS'))[0]).toMatchObject({ last_deleted: true, last_body: null, unread_count: 0 });
  });

  it('mute stops pushes; clear empties the chat for you only until the next message', async () => {
    const [a, b] = [await createUser(), await createUser()];
    await follow(b.id, a.id);
    await withDevice(b.id);
    const m = await send(a.id, b.id, 'ping');
    expect(await pushRows(m.message_id)).toHaveLength(1);
    await one('SELECT * FROM fn_update_conversation($1, $2, true, NULL)', [b.id, m.conversation_id]);
    expect(await pushRows(m.message_id)).toEqual([]);
    expect((await send(a.id, b.id, 'pong')).recipient_muted).toBe(true);

    await one('SELECT * FROM fn_update_conversation($1, $2, NULL, true)', [b.id, m.conversation_id]);
    expect(await list(b.id)).toEqual([]);
    expect(await messages(b.id, m.conversation_id)).toEqual([]);
    expect(await messages(a.id, m.conversation_id)).toHaveLength(2);
    await send(a.id, b.id, 'new');
    expect((await messages(b.id, m.conversation_id)).map((x) => x.body)).toEqual(['new']);
  });

  it('a push says it is a request, and is not sent once read', async () => {
    const [a, b] = [await createUser(), await createUser()];
    await withDevice(b.id);
    const m = await send(a.id, b.id, 'Hello there');
    expect((await pushRows(m.message_id))[0]).toMatchObject({ sender_username: a.username, kind: 'TEXT', body: 'Hello there', is_request: true });
    await one('SELECT * FROM fn_mark_conversation_read($1, $2, NULL)', [b.id, m.conversation_id]);
    expect(await pushRows(m.message_id)).toEqual([]);
  });
});

describe('reports and removal (BR-CH-08)', () => {
  it('a member reports the other’s message; the admin sees it with only the ten before it, and removes it', async () => {
    const [a, b] = [await createUser(), await createUser()];
    await follow(b.id, a.id);
    const sentRows: Row[] = [];
    for (let i = 1; i <= 12; i++) sentRows.push(await send(a.id, b.id, `m${i}`));
    const bad = await send(a.id, b.id, 'nasty');
    const own = await send(b.id, a.id, 'mine');

    await expectJa(one(`SELECT * FROM fn_submit_report($1, 'MESSAGE', $2, 'HARASSMENT', NULL)`, [b.id, own.message_id]), 'JA422', 'CANNOT_REPORT_SELF');
    const outsider = await createUser();
    await expectJa(one(`SELECT * FROM fn_submit_report($1, 'MESSAGE', $2, 'HARASSMENT', NULL)`, [outsider.id, bad.message_id]), 'JA404', 'MESSAGE_NOT_FOUND');
    const report = await one(`SELECT * FROM fn_submit_report($1, 'MESSAGE', $2, 'HARASSMENT', NULL)`, [b.id, bad.message_id]);

    const admin = await createAdmin();
    const queue = await q(`SELECT * FROM fn_admin_list_reports($1, NULL, 'MESSAGE', NULL, NULL, 50)`, [admin]);
    expect(queue.find((r) => r.report_id === report.report_id)).toMatchObject({ target_message_id: bad.message_id, target_preview: 'nasty', reported_user_id: a.id });
    const detail = await one('SELECT * FROM fn_admin_get_report($1, $2)', [admin, report.report_id]);
    expect(detail.target).toMatchObject({ messageId: bad.message_id, body: 'nasty', kind: 'TEXT' });
    expect(detail.target.context.map((c: Row) => c.body)).toEqual(['m3', 'm4', 'm5', 'm6', 'm7', 'm8', 'm9', 'm10', 'm11', 'm12']);

    await one('SELECT * FROM fn_admin_remove_message($1, $2, $3, $4)', [admin, bad.message_id, 'harassment', report.report_id]);
    expect((await messages(b.id, bad.conversation_id)).find((m) => m.message_id === bad.message_id)).toMatchObject({ deleted: true, body: null });
    expect((await one('SELECT status FROM reports WHERE id = $1', [report.report_id], owner)).status).toBe('RESOLVED');
    await expectJa(one('SELECT * FROM fn_admin_remove_message($1, $2, $3)', [admin, bad.message_id, 'again']), 'JA409', 'INVALID_STATE');
  });
});

describe('account purge', () => {
  it('takes the purged person’s chats with them', async () => {
    const [leaver, other] = [await createUser(), await createUser()];
    const m = await send(other.id, leaver.id, 'bye?');
    await one('SELECT * FROM fn_request_account_deletion($1)', [leaver.id]);
    await owner.query(`UPDATE users SET deletion_requested_at = now() - interval '31 days' WHERE id = $1`, [leaver.id]);
    while ((await one('SELECT processed FROM fn_maint_purge_deleted_accounts(500)')).processed > 0) { /* drain */ }
    expect(await q('SELECT 1 FROM conversations WHERE id = $1', [m.conversation_id], owner)).toHaveLength(0);
    expect(await list(other.id)).toEqual([]);
  });
});
