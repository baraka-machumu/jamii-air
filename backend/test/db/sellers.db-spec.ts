// Increment K, stage K6a (BRS §6.3): sellers (BR-SH-02/03, D-17, NFR-11). An applicant sends their
// shop, payout number, NIDA number (sealed by the API) and an ID photo; one application waits at a
// time; an admin approves (a seller with one delivery fee per shop order) or rejects with a reason,
// which deletes the NIDA number and the photo; the applicant is told; an admin suspends a seller;
// looking at an ID photo is audit-logged. K6a.2: every application names the Lipa merchant account
// the API signed in to; one Lipa account belongs to one shop.
import { randomBytes } from 'node:crypto';
import { createAdmin, createUser, expectJa, expectSqlState, one, owner, q } from './helpers.ts';

const SEALED = Buffer.from('01aabbccddeeff00112233445566778899aabbccddeeff', 'hex');

async function idUpload(userId: string): Promise<string> {
  return (await one(`SELECT * FROM fn_create_upload_intent($1, 'IMAGE', 'SELLER_ID', 'image/jpeg', 2048)`, [userId])).media_id;
}

/** A fresh 8-digit Lipa code. */
const lipaCode = () => String(10_000_000 + randomBytes(4).readUInt32BE() % 90_000_000);

async function apply(userId: string, opts: { shop?: string; media?: string; rules?: boolean; msisdn?: string; lipa?: string | null } = {}) {
  return one(`SELECT * FROM fn_submit_seller_application($1, $2, 'FASHION', 'Vitenge na kanga', 'Dar es Salaam', 'MPESA',
      $3, 'Amina Juma', $4, '6789', $5, $6, $7, 'AJ KANGA', '151017291')`,
    [userId, opts.shop ?? `Duka ${randomBytes(2).toString('hex')}`, opts.msisdn ?? '+255712345678', SEALED,
      opts.media ?? await idUpload(userId), opts.rules ?? true, opts.lipa === undefined ? lipaCode() : opts.lipa]);
}

const decide = (admin: string, id: string, approve: boolean, note = 'Checked the ID') =>
  one('SELECT * FROM fn_admin_decide_seller_application($1, $2, $3, $4)', [admin, id, approve, note]);
const mine = (userId: string) => one('SELECT * FROM fn_get_my_seller($1)', [userId]);

describe('fn_submit_seller_application (BR-SH-02)', () => {
  it('waits as PENDING with its ID photo to process; one at a time; the rules must be accepted', async () => {
    const me = await createUser();
    const media = await idUpload(me.id);
    const sent = await apply(me.id, { media, shop: 'Kanga Bora' });
    expect(sent).toMatchObject({ status: 'PENDING', media_to_process: [media] });
    expect(await mine(me.id)).toMatchObject({ is_seller: false, application_status: 'PENDING', application_shop_name: 'Kanga Bora' });
    await expectJa(apply(me.id), 'JA409', 'APPLICATION_PENDING');

    const other = await createUser();
    await expectJa(apply(other.id, { rules: false }), 'JA422', 'RULES_NOT_ACCEPTED');
    await expectJa(apply(other.id, { msisdn: '0712345678' }), 'JA400', 'APPLICATION_INVALID');
    const postMedia = (await one(`SELECT * FROM fn_create_upload_intent($1, 'IMAGE', 'POST', 'image/jpeg', 2048)`, [other.id])).media_id;
    await expectJa(apply(other.id, { media: postMedia }), 'JA400', 'MEDIA_NOT_ATTACHABLE');
    await expectJa(apply(other.id, { media }), 'JA404', 'MEDIA_NOT_FOUND');
  });

  it('needs a Lipa merchant account that is not behind someone else’s shop or waiting application (K6a.2)', async () => {
    const [me, other, admin] = [await createUser(), await createUser(), await createAdmin()];
    await expectJa(apply(me.id, { lipa: null }), 'JA400', 'APPLICATION_INVALID');
    await expectJa(apply(me.id, { lipa: '30-400' }), 'JA400', 'APPLICATION_INVALID');

    const code = lipaCode();
    expect(await one('SELECT * FROM fn_check_seller_merchant($1, $2)', [me.id, code])).toEqual({ lipa_code: code });
    const sent = await apply(me.id, { lipa: code });
    await expectJa(one('SELECT * FROM fn_check_seller_merchant($1, $2)', [me.id, code]), 'JA409', 'APPLICATION_PENDING');
    await expectJa(one('SELECT * FROM fn_check_seller_merchant($1, $2)', [other.id, code]), 'JA409', 'MERCHANT_IN_USE');
    await expectJa(apply(other.id, { lipa: code }), 'JA409', 'MERCHANT_IN_USE');

    // Rejected: the TIN is forgotten, the code and name are kept, and the code is free again.
    await decide(admin, sent.application_id, false, 'The ID photo is unreadable');
    const row = await one('SELECT * FROM seller_applications WHERE id = $1', [sent.application_id], owner);
    expect(row).toMatchObject({ lipa_code: code, lipa_name: 'AJ KANGA', lipa_tin: null });
    expect(row.lipa_verified_at).toBeInstanceOf(Date);
    const again = await apply(other.id, { lipa: code });

    // Approved: the shop keeps the Lipa code, and nobody else can apply with it.
    await decide(admin, again.application_id, true);
    expect((await one('SELECT lipa_code FROM sellers WHERE user_id = $1', [other.id], owner)).lipa_code).toBe(code);
    await expectJa(one('SELECT * FROM fn_check_seller_merchant($1, $2)', [me.id, code]), 'JA409', 'MERCHANT_IN_USE');
    await expectJa(one('SELECT * FROM fn_check_seller_merchant($1, $2)', [other.id, code]), 'JA409', 'ALREADY_SELLER');
  });

  it('a video cannot be an ID photo', async () => {
    const me = await createUser();
    await expectSqlState(one(`SELECT * FROM fn_create_upload_intent($1, 'VIDEO', 'SELLER_ID', 'video/mp4', 4000000)`, [me.id]), '23514');
  });
});

describe('the admin decides (BR-SH-03, NFR-11)', () => {
  it('approves: a seller with the shop and payout number applied with, told by an Activity row', async () => {
    const [me, admin] = [await createUser(), await createAdmin()];
    const sent = await apply(me.id, { shop: 'Kanga Bora' });
    const queue = await q(`SELECT * FROM fn_admin_list_seller_applications($1, 'PENDING', NULL, NULL, 50)`, [admin]);
    expect(queue.find((r) => r.application_id === sent.application_id)).toMatchObject({ username: me.username, reports_against: 0 });
    const detail = await one('SELECT * FROM fn_admin_get_seller_application($1, $2)', [admin, sent.application_id]);
    expect(detail).toMatchObject({
      nida_last4: '6789', legal_name: 'Amina Juma', has_id_photo: true, payout_msisdn: '+255712345678',
      lipa_name: 'AJ KANGA', lipa_tin: '151017291',
    });
    expect(detail.lipa_code).toMatch(/^\d{8}$/);
    expect(Object.keys(detail)).not.toContain('nida_enc');

    const decided = await decide(admin, sent.application_id, true);
    expect(decided).toMatchObject({ status: 'APPROVED', user_id: me.id });
    expect(await mine(me.id)).toMatchObject({
      is_seller: true, shop_name: 'Kanga Bora', payout_network: 'MPESA', delivery_fee_tzs: '0', offers_pickup: false, suspended: false,
    });
    const activity = await q('SELECT * FROM fn_get_notifications($1, NULL, NULL, 20)', [me.id]);
    expect(activity.map((n) => n.type)).toContain('SELLER_APPROVED');
    await expectJa(decide(admin, sent.application_id, false), 'JA409', 'INVALID_STATE');
    await expectJa(apply(me.id), 'JA409', 'ALREADY_SELLER');
  });

  it('rejects with a reason: the NIDA number and the ID photo are deleted; the applicant may apply again', async () => {
    const [me, admin] = [await createUser(), await createAdmin()];
    const media = await idUpload(me.id);
    const sent = await apply(me.id, { media });
    await decide(admin, sent.application_id, false, 'The ID photo is unreadable');
    const row = await one('SELECT * FROM seller_applications WHERE id = $1', [sent.application_id], owner);
    expect(row).toMatchObject({ status: 'REJECTED', reason: 'The ID photo is unreadable', nida_enc: null, id_media_id: null });
    expect((await one('SELECT status FROM media_assets WHERE id = $1', [media], owner)).status).toBe('DELETED');
    expect(await mine(me.id)).toMatchObject({ is_seller: false, application_status: 'REJECTED', application_reason: 'The ID photo is unreadable' });
    await expectJa(one('SELECT * FROM fn_admin_get_seller_id_photo($1, $2)', [admin, sent.application_id]), 'JA404', 'ID_PHOTO_NOT_FOUND');
    expect((await apply(me.id)).status).toBe('PENDING');
  });

  it('logs every look at an ID photo', async () => {
    const [me, admin] = [await createUser(), await createAdmin()];
    const sent = await apply(me.id);
    expect(await one('SELECT * FROM fn_admin_get_seller_id_photo($1, $2)', [admin, sent.application_id])).toEqual({ object_key: null });
    await one('SELECT * FROM fn_admin_get_seller_id_photo($1, $2)', [admin, sent.application_id]);
    const looks = await q(`SELECT * FROM admin_audit_log WHERE action = 'SELLER_ID_VIEWED' AND target_id = $1`, [sent.application_id], owner);
    expect(looks).toHaveLength(2);
    expect(looks[0]).toMatchObject({ admin_id: admin, target_type: 'SELLER_APPLICATION' });
  });

  it('suspends and reinstates a seller; the seller sets one delivery fee and pick-up', async () => {
    const [me, admin, notSeller] = [await createUser(), await createAdmin(), await createUser()];
    await decide(admin, (await apply(me.id)).application_id, true);
    expect(await one('SELECT * FROM fn_update_seller_settings($1, $2)', [me.id, JSON.stringify({ deliveryFeeTzs: 3000, offersPickup: true })]))
      .toEqual({ delivery_fee_tzs: '3000', offers_pickup: true });
    await expectJa(one('SELECT * FROM fn_update_seller_settings($1, $2)', [me.id, '{"deliveryFeeTzs": -1}']), 'JA400', 'DELIVERY_FEE_INVALID');
    await expectJa(one('SELECT * FROM fn_update_seller_settings($1, $2)', [notSeller.id, '{"offersPickup": true}']), 'JA403', 'NOT_A_SELLER');

    await one(`SELECT * FROM fn_admin_set_seller_suspended($1, $2, true, 'Selling fakes')`, [admin, me.id]);
    expect(await mine(me.id)).toMatchObject({ suspended: true, suspended_reason: 'Selling fakes' });
    await expectJa(one(`SELECT * FROM fn_admin_set_seller_suspended($1, $2, true, 'Again')`, [admin, me.id]), 'JA409', 'INVALID_STATE');
    await one(`SELECT * FROM fn_admin_set_seller_suspended($1, $2, false, 'Appeal')`, [admin, me.id]);
    expect((await mine(me.id)).suspended).toBe(false);
    await expectJa(one(`SELECT * FROM fn_admin_set_seller_suspended($1, $2, true, 'Nope')`, [admin, notSeller.id]), 'JA404', 'SELLER_NOT_FOUND');
  });
});

describe('who can read seller data', () => {
  it('the app role reads neither table', async () => {
    await expectSqlState(q('SELECT * FROM seller_applications LIMIT 1'), '42501');
    await expectSqlState(q('SELECT * FROM sellers LIMIT 1'), '42501');
  });
});
