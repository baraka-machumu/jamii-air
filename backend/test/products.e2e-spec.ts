// Kidili K6b end to end: the catalogue over HTTP (BR-SH-01, 04, 05, 15). An approved seller lists a
// product with real photos through the media worker; Shops shows it once processed; the product
// page, My shop, the shop card; edit, pause, resume, delete; a buyer reports it and the portal hides
// it with the report closed. Every response is checked against its OpenAPI schema.
import type { INestApplication } from '@nestjs/common';
import pg from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import {
  adminSession, as, createApp, expectConforms, mediaProcessor, merchantToken, openApiDocument, registerUser, type TestUser, uploadPhoto,
} from './support.js';

describe('Products (e2e)', () => {
  let app: INestApplication<App>;
  let doc: Awaited<ReturnType<typeof openApiDocument>>;
  let owner: pg.Pool;

  /** A user approved as a seller through the real application and the portal. */
  async function seller(admin: { accessToken: string }): Promise<TestUser> {
    const me = await registerUser(app, 'shop');
    const idMediaId = await uploadPhoto(app, me, 'SELLER_ID');
    const token = await merchantToken(app, me);
    const sent = (await as(app, me).post('/api/v1/sellers/applications').send({
      merchantToken: token, shopName: `Duka ${me.username.slice(-6)}`, category: 'FASHION', region: 'Arusha', payoutNetwork: 'MPESA',
      payoutMsisdn: '+255712345678', legalName: 'Neema Mollel', nidaNumber: '19900101123450001234', idMediaId, rulesAccepted: true,
    }).expect(201)).body;
    await request(app.getHttpServer()).post(`/api/v1/admin/seller-applications/${sent.application.id}/approve`)
      .set('Authorization', `Bearer ${admin.accessToken}`).send({ note: 'ID checked' }).expect(200);
    return me;
  }

  beforeAll(async () => {
    app = await createApp();
    doc = await openApiDocument(app);
    owner = new pg.Pool({ connectionString: process.env.MIGRATION_DATABASE_URL, max: 1 });
  });

  afterAll(async () => {
    await owner.end();
    await app.close();
  });

  it('lists, shows, edits, pauses, reports, hides and deletes a product', async () => {
    const admin = await adminSession(app, 'MODERATOR');
    const asAdmin = (method: 'get' | 'post', url: string) =>
      request(app.getHttpServer())[method](url).set('Authorization', `Bearer ${admin.accessToken}`);
    const [shop, buyer] = [await seller(admin), await registerUser(app, 'buyer')];
    const worker = await mediaProcessor(app);

    const photos = [await uploadPhoto(app, shop, 'PRODUCT'), await uploadPhoto(app, shop, 'PRODUCT')];
    const body = {
      name: 'Kitenge dress', category: 'FASHION', description: 'Cotton, made in Arusha', priceTzs: 45000, pickupAllowed: true,
      mediaIds: photos, options: [{ label: 'S', stock: 2 }, { label: 'M', stock: 0 }],
    };
    const made = (await as(app, shop).post('/api/v1/products').set('Idempotency-Key', 'product-e2e-0001').send(body).expect(201)).body;
    expectConforms(doc, 'Product', made);
    expect(made).toMatchObject({ isMine: true, status: 'ACTIVE', priceTzs: 45000, pickupAvailable: false });
    expect(made.photos.map((p: { status: string }) => p.status)).toEqual(['UPLOADED', 'UPLOADED']);
    const replay = (await as(app, shop).post('/api/v1/products').set('Idempotency-Key', 'product-e2e-0001').send(body).expect(201)).body;
    expect(replay.id).toBe(made.id);

    // Not on sale until a photo is processed.
    await as(app, buyer).get(`/api/v1/products/${made.id}`).expect(404);
    for (const id of photos) expect(await worker.process(id)).toBe('READY');
    const listed = (await as(app, buyer).get(`/api/v1/shops/products?sellerId=${shop.id}`).expect(200)).body;
    expectConforms(doc, 'ShopProductPage', listed);
    expect(listed.items).toHaveLength(1);
    expect(listed.items[0]).toMatchObject({ id: made.id, name: 'Kitenge dress', inStock: true, sellerUsername: shop.username });
    expect(listed.items[0].cover.thumbUrl).toMatch(/thumb/);
    const searched = (await as(app, buyer).get('/api/v1/shops/products?q=KITENGE&category=FASHION&limit=50').expect(200)).body;
    expect(searched.items.some((p: { id: string }) => p.id === made.id)).toBe(true);
    const page = (await as(app, buyer).get(`/api/v1/products/${made.id}`).expect(200)).body;
    expectConforms(doc, 'Product', page);
    expect(page).toMatchObject({ isMine: false, hiddenReason: null, seller: { id: shop.id, deliveryFeeTzs: 0 } });
    expect(page.options.map((o: { label: string; stock: number }) => [o.label, o.stock])).toEqual([['S', 2], ['M', 0]]);
    const card = (await as(app, buyer).get(`/api/v1/shops/${shop.id}`).expect(200)).body;
    expectConforms(doc, 'Shop', card);
    expect(card).toMatchObject({ productsOnSale: 1, isMine: false, suspended: false });

    // Edit: keep the second photo, change the price and an option; the first photo is deleted.
    const edited = (await as(app, shop).put(`/api/v1/products/${made.id}`).send({
      ...body, priceTzs: 40000, mediaIds: [photos[1]], options: [{ id: page.options[0].id, label: 'S', stock: 5 }],
    }).expect(200)).body;
    expect(edited).toMatchObject({ priceTzs: 40000, options: [{ id: page.options[0].id, label: 'S', stock: 5 }] });
    expect(edited.photos.map((p: { id: string }) => p.id)).toEqual([photos[1]]);
    const { rows: [first] } = await owner.query('SELECT status FROM media_assets WHERE id = $1', [photos[0]]);
    expect(first.status).toBe('DELETED');

    const mine = (await as(app, shop).get('/api/v1/me/products').expect(200)).body;
    expectConforms(doc, 'MyProductPage', mine);
    expect(mine.items[0]).toMatchObject({ id: made.id, stockTotal: 5, optionCount: 1, photosProcessing: 0 });

    const paused = (await as(app, shop).post(`/api/v1/products/${made.id}/pause`).expect(200)).body;
    expectConforms(doc, 'ProductState', paused);
    expect(paused.status).toBe('PAUSED');
    await as(app, buyer).get(`/api/v1/products/${made.id}`).expect(404);
    expect((await as(app, shop).post(`/api/v1/products/${made.id}/resume`).expect(200)).body.status).toBe('ACTIVE');

    // A buyer reports it; the portal hides it and closes the report; the seller reads why.
    const report = (await as(app, buyer).post('/api/v1/reports').send({ targetType: 'PRODUCT', targetId: made.id, reason: 'FALSE_INFORMATION' }).expect(201)).body;
    const queue = (await asAdmin('get', '/api/v1/admin/reports?type=PRODUCT&limit=50').expect(200)).body.items;
    const row = queue.find((r: { reportId: string }) => r.reportId === report.id);
    expect(row).toMatchObject({ targetProductId: made.id, targetPreview: 'Kitenge dress' });
    const detail = (await asAdmin('get', `/api/v1/admin/reports/${report.id}`).expect(200)).body;
    expectConforms(doc, 'AdminReportDetail', detail);
    expect(detail.target).toMatchObject({ productId: made.id, priceTzs: 40000 });

    const products = (await asAdmin('get', `/api/v1/admin/products?filter=REPORTED&q=${shop.username}`).expect(200)).body;
    expectConforms(doc, 'AdminProductPage', products);
    expect(products.items.map((p: { productId: string }) => p.productId)).toEqual([made.id]);
    const hidden = (await asAdmin('post', `/api/v1/admin/products/${made.id}/hide`).send({ note: 'Counterfeit brand', reportId: report.id }).expect(200)).body;
    expectConforms(doc, 'ProductHiddenState', hidden);
    await as(app, buyer).get(`/api/v1/products/${made.id}`).expect(404);
    expect((await as(app, shop).get(`/api/v1/products/${made.id}`).expect(200)).body.hiddenReason).toBe('Counterfeit brand');
    const adminPage = (await asAdmin('get', `/api/v1/admin/products/${made.id}`).expect(200)).body;
    expectConforms(doc, 'AdminProduct', adminPage);
    expect(adminPage.history.map((h: { action: string }) => h.action)).toEqual(['HIDE_PRODUCT']);
    expect(adminPage.reports).toEqual([]);
    await asAdmin('post', `/api/v1/admin/products/${made.id}/unhide`).send({ note: 'Seller showed receipts' }).expect(200);
    await as(app, buyer).get(`/api/v1/products/${made.id}`).expect(200);

    await as(app, shop).delete(`/api/v1/products/${made.id}`).expect(204);
    await as(app, shop).get(`/api/v1/products/${made.id}`).expect(404);
    expect((await as(app, shop).get('/api/v1/me/products').expect(200)).body.items).toEqual([]);
  });

  it('refuses non-sellers, a video, bad prices and options, and another seller’s product', async () => {
    const admin = await adminSession(app, 'MODERATOR');
    const [shop, other, notSeller] = [await seller(admin), await seller(admin), await registerUser(app, 'plain')];
    const product = async (user: TestUser, extra: Record<string, unknown>, status: number) => {
      const mediaIds = [await uploadPhoto(app, user, 'PRODUCT')]; // before the request: supertest's server is per request
      return as(app, user).post('/api/v1/products').send({
        name: 'Sabuni ya asili', category: 'BEAUTY', priceTzs: 3000, pickupAllowed: false,
        mediaIds, options: [{ label: null, stock: 10 }], ...extra,
      }).expect(status);
    };

    expect((await product(notSeller, {}, 403)).body.error.code).toBe('NOT_A_SELLER');
    await product(shop, { priceTzs: 50 }, 400);
    expect((await product(shop, { options: [{ label: 'A', stock: 1 }, { label: 'a', stock: 1 }] }, 400)).body.error.code).toBe('PRODUCT_OPTIONS_INVALID');
    await as(app, shop).post('/api/v1/media/uploads').send({ kind: 'VIDEO', purpose: 'PRODUCT', mimeType: 'video/mp4', byteSize: 1000 }).expect(400);
    const made = (await product(shop, {}, 201)).body;
    const theirs = [await uploadPhoto(app, other, 'PRODUCT')];
    expect((await as(app, other).put(`/api/v1/products/${made.id}`).send({
      name: 'Mine now', category: 'BEAUTY', priceTzs: 3000, pickupAllowed: false, mediaIds: theirs, options: [{ label: null, stock: 1 }],
    }).expect(404)).body.error.code).toBe('PRODUCT_NOT_FOUND');
    await as(app, other).post(`/api/v1/products/${made.id}/pause`).expect(404);
    await as(app, other).delete(`/api/v1/products/${made.id}`).expect(404);
    expect((await as(app, notSeller).get(`/api/v1/shops/${notSeller.id}`).expect(404)).body.error.code).toBe('SHOP_NOT_FOUND');
    await as(app, notSeller).get('/api/v1/me/products').expect(403);
  });
});
