// Kidili K6a end to end: sellers over HTTP (BR-SH-02/03, D-17, NFR-11). Sign in to a Lipa merchant
// account (K6a.2, a local stand-in for Lipa), then apply to sell with a real ID photo through the
// media worker; the portal's queue and detail (the NIDA number masked, the Lipa account), Show ID
// photo (a presigned link, audit-logged), reject with a reason (the applicant reads it), approve
// (the applicant is a seller and is told), the shop's delivery fee and pick-up, suspend and
// reinstate.
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import {
  adminSession, as, createApp, LIPA_PASSPHRASE, lipaCode, mediaProcessor, merchantToken, registerUser, type TestUser, uploadPhoto,
} from './support.js';

/** The stand-in's NIDA number for a Lipa code. */
const nidaOf = (code: string) => `19980623${code.padStart(12, '0')}`;

describe('Sellers (e2e)', () => {
  let app: INestApplication<App>;

  /** Sign in to Lipa (unless `extra` has a token), upload an ID photo, then POST the application; checked against `status`. */
  async function apply(user: TestUser, extra: Record<string, unknown> = {}, status = 201) {
    const token = (extra.merchantToken as string | undefined) ?? await merchantToken(app, user);
    const idMediaId = await uploadPhoto(app, user, 'SELLER_ID');
    return as(app, user).post('/api/v1/sellers/applications').send({
      merchantToken: token, shopName: 'Kanga Bora', category: 'FASHION', about: 'Vitenge na kanga', region: 'Dar es Salaam',
      payoutNetwork: 'MPESA', payoutMsisdn: '+255712345678', idMediaId, rulesAccepted: true, ...extra,
    }).expect(status);
  }
  const check = (user: TestUser, lipa: string, passphrase = LIPA_PASSPHRASE) =>
    as(app, user).post('/api/v1/sellers/merchant-check').send({ lipaCode: lipa, passphrase });

  beforeAll(async () => {
    app = await createApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('applies, is rejected with a reason, applies again, is approved and sets up the shop', async () => {
    const me = await registerUser(app);
    const admin = await adminSession(app, 'MODERATOR');
    const asAdmin = (method: 'get' | 'post', url: string) =>
      request(app.getHttpServer())[method](url).set('Authorization', `Bearer ${admin.accessToken}`);

    expect((await as(app, me).get('/api/v1/me/seller').expect(200)).body).toEqual({ isSeller: false, shop: null, application: null });
    const code = lipaCode();
    const NIDA = nidaOf(code);
    const token = await merchantToken(app, me, code);
    // The name and NIDA number are Lipa's; what the phone says instead is ignored.
    const first = (await apply(me, { merchantToken: token, legalName: 'Someone Else', nidaNumber: '19900101123450006789' })).body;
    expect(first).toMatchObject({ isSeller: false, application: { status: 'PENDING', shopName: 'Kanga Bora', reason: null } });
    expect((await check(me, code).expect(409)).body.error.code).toBe('APPLICATION_PENDING');
    expect((await apply(me, { merchantToken: token }, 409)).body.error.code).toBe('APPLICATION_PENDING');

    const queue = (await asAdmin('get', '/api/v1/admin/seller-applications?status=PENDING&limit=50').expect(200)).body.items;
    const row = queue.find((r: { userId: string }) => r.userId === me.id);
    expect(row).toMatchObject({ shopName: 'Kanga Bora', username: me.username, reportsAgainst: 0, suspended: false });
    const detail = (await asAdmin('get', `/api/v1/admin/seller-applications/${row.applicationId}`).expect(200)).body;
    expect(detail).toMatchObject({
      nidaLast4: NIDA.slice(-4), legalName: 'THERESIA JOHN NGASSA', hasIdPhoto: true, payoutMsisdn: '+255712345678',
      lipaCode: code, lipaName: 'TJ NAFAKA', lipaTin: '151017291',
    });
    expect(detail.lipaVerifiedAt).toEqual(expect.any(String));
    expect(JSON.stringify(detail)).not.toContain(NIDA);

    // The ID photo is processed privately: no extension, so the public bucket never serves it.
    const owner = new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL, max: 1 });
    const { rows: [app1] } = await owner.query('SELECT id_media_id FROM seller_applications WHERE id = $1', [row.applicationId]);
    expect(await (await mediaProcessor(app)).process(app1.id_media_id)).toBe('READY');
    const photo = (await asAdmin('post', `/api/v1/admin/seller-applications/${row.applicationId}/id-photo`).expect(200)).body;
    expect(photo.url).toMatch(/\/feed\?/);
    const { rows: looks } = await owner.query(`SELECT 1 FROM admin_audit_log WHERE action = 'SELLER_ID_VIEWED' AND target_id = $1`, [row.applicationId]);
    expect(looks).toHaveLength(1);
    const { rows: [sealed] } = await owner.query('SELECT nida_enc FROM seller_applications WHERE id = $1', [row.applicationId]);
    expect(Buffer.from(sealed.nida_enc).toString('utf8')).not.toContain(NIDA);

    await asAdmin('post', `/api/v1/admin/seller-applications/${row.applicationId}/reject`).send({ note: 'The ID photo is blurry' }).expect(200);
    const rejected = (await as(app, me).get('/api/v1/me/seller').expect(200)).body;
    expect(rejected.application).toMatchObject({ status: 'REJECTED', reason: 'The ID photo is blurry' });
    const { rows: [gone] } = await owner.query('SELECT nida_enc, id_media_id FROM seller_applications WHERE id = $1', [row.applicationId]);
    expect(gone).toEqual({ nida_enc: null, id_media_id: null });
    const activity = (await as(app, me).get('/api/v1/notifications').expect(200)).body.items;
    expect(activity[0]).toMatchObject({ type: 'SELLER_REJECTED' });

    // After a rejection the same person may apply again with the same Lipa account.
    const second = (await apply(me, { merchantToken: await merchantToken(app, me, code) })).body;
    await asAdmin('post', `/api/v1/admin/seller-applications/${second.application.id}/approve`).send({ note: 'ID checked' }).expect(200);
    const seller = (await as(app, me).get('/api/v1/me/seller').expect(200)).body;
    expect(seller).toMatchObject({
      isSeller: true, shop: { shopName: 'Kanga Bora', payoutNetwork: 'MPESA', deliveryFeeTzs: 0, offersPickup: false, suspended: false },
      application: { status: 'APPROVED' },
    });
    expect((await as(app, me).patch('/api/v1/me/seller').send({ deliveryFeeTzs: 3000, offersPickup: true }).expect(200)).body)
      .toEqual({ deliveryFeeTzs: 3000, offersPickup: true });

    await asAdmin('post', `/api/v1/admin/sellers/${me.id}/suspend`).send({ note: 'Selling fakes' }).expect(200);
    expect((await as(app, me).get('/api/v1/me/seller').expect(200)).body.shop).toMatchObject({ suspended: true, suspendedReason: 'Selling fakes' });
    await asAdmin('post', `/api/v1/admin/sellers/${me.id}/reinstate`).send({ note: 'Appeal' }).expect(200);
    const approvedTab = (await asAdmin('get', '/api/v1/admin/seller-applications?status=APPROVED&limit=50').expect(200)).body.items;
    expect(approvedTab.some((r: { userId: string }) => r.userId === me.id)).toBe(true);
    await owner.end();
  });

  it('refuses a bad NIDA number, a bad phone number, unaccepted rules and a video ID', async () => {
    const me = await registerUser(app);
    const token = await merchantToken(app, me);
    await apply(me, { merchantToken: token, nidaNumber: '12345' }, 400);
    await apply(me, { merchantToken: token, payoutMsisdn: '0712345678' }, 400);
    await apply(me, { merchantToken: token, rulesAccepted: false }, 400);
    await as(app, me).post('/api/v1/media/uploads').send({ kind: 'VIDEO', purpose: 'SELLER_ID', mimeType: 'video/mp4', byteSize: 1000 }).expect(400);
    expect((await as(app, me).patch('/api/v1/me/seller').send({ offersPickup: true }).expect(403)).body.error.code).toBe('NOT_A_SELLER');
  });

  it('signs in to Lipa: what the form starts from, a refused password, Lipa down, one Lipa account per shop (K6a.2)', async () => {
    const [me, other] = [await registerUser(app), await registerUser(app)];
    const code = lipaCode();
    const ok = (await check(me, code).expect(200)).body;
    expect(ok).toEqual({
      merchantToken: expect.any(String), expiresAt: expect.any(String), lipaCode: code, lipaName: 'TJ NAFAKA',
      legalName: 'THERESIA JOHN NGASSA', nidaLast4: nidaOf(code).slice(-4), region: 'Dodoma', payoutNetwork: 'MPESA',
      payoutMsisdn: '+255754000111',
    });
    expect(JSON.stringify(ok)).not.toContain(nidaOf(code));

    // A wrong password is not "Lipa is down"; five of them stop tries for that code for an hour.
    const locked = lipaCode();
    for (let i = 0; i < 5; i++) expect((await check(me, locked, 'wrong').expect(422)).body.error.code).toBe('MERCHANT_LOGIN_FAILED');
    expect((await check(me, locked).expect(429)).body.error.code).toBe('RATE_LIMITED');
    expect((await check(me, lipaCode('99')).expect(503)).body.error.code).toBe('MERCHANT_UNAVAILABLE');
    expect((await check(me, '12-34').expect(400)).body.error.code).toBe('VALIDATION_FAILED');

    // The token is the viewer's own and cannot be made up.
    expect((await apply(other, { merchantToken: ok.merchantToken }, 422)).body.error.code).toBe('MERCHANT_CHECK_EXPIRED');
    expect((await apply(me, { merchantToken: 'x'.repeat(40) }, 422)).body.error.code).toBe('MERCHANT_CHECK_EXPIRED');

    // One Lipa account, one shop: someone else cannot sign in to it for Kidili while it waits.
    await apply(me, { merchantToken: ok.merchantToken });
    expect((await check(other, code).expect(409)).body.error.code).toBe('MERCHANT_IN_USE');
  });

  it('asks for the name and NIDA number when Lipa has none', async () => {
    const me = await registerUser(app);
    const bare = (await check(me, lipaCode('88')).expect(200)).body;
    // T-PESA is not a network Kidili pays to: no network, and the merchant's phone as the number.
    expect(bare).toMatchObject({ legalName: null, nidaLast4: null, region: null, payoutNetwork: null, payoutMsisdn: '+255738045347' });
    expect((await apply(me, { merchantToken: bare.merchantToken }, 400)).body.error.code).toBe('APPLICATION_INVALID');
    await apply(me, { merchantToken: bare.merchantToken, legalName: 'Amina Juma', nidaNumber: '19900101123450006789' });
  });
});
