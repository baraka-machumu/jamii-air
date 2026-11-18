// Increment K, stage K6b (BRS §6.3): the catalogue (BR-SH-01, 04, 05, 15). An approved seller lists
// products with photos and options, edits, pauses and deletes them; Shops shows what is on sale once
// a photo is ready; a suspension, a block or an admin's hide takes a product off sale; a product can
// be reported and the portal hides it.
import { randomBytes } from 'node:crypto';
import { block, createAdmin, createUpload, createUser, expectJa, expectSqlState, one, owner, q, variantsFor, type Row } from './helpers.ts';

const BLURHASH = 'LEHV6nWB2yk8pyo0adR*.7kCMdnj';
const SEALED = Buffer.from('01aabbccddeeff00112233445566778899aabbccddeeff', 'hex');

async function makeSeller(admin?: string): Promise<{ id: string; username: string; shop: string }> {
  const me = await createUser();
  const shop = `Duka ${randomBytes(3).toString('hex')}`;
  const idPhoto = (await one(`SELECT * FROM fn_create_upload_intent($1, 'IMAGE', 'SELLER_ID', 'image/jpeg', 2048)`, [me.id])).media_id;
  const sent = await one(`SELECT * FROM fn_submit_seller_application($1, $2, 'FASHION', NULL, 'Arusha', 'MPESA',
      '+255712345678', 'Neema Mollel', $3, '1234', $4, true, $5, NULL, NULL)`,
    [me.id, shop, SEALED, idPhoto, String(10_000_000 + randomBytes(4).readUInt32BE() % 90_000_000)]);
  await one(`SELECT * FROM fn_admin_decide_seller_application($1, $2, true, 'Checked the ID')`, [admin ?? await createAdmin(), sent.application_id]);
  return { id: me.id, username: me.username, shop };
}

const photo = async (userId: string) =>
  (await one(`SELECT * FROM fn_create_upload_intent($1, 'IMAGE', 'PRODUCT', 'image/jpeg', 2048)`, [userId])).media_id as string;

const ready = (userId: string, mediaId: string) =>
  one('SELECT * FROM fn_complete_media_processing($1, 1080, 1080, $2, $3)', [mediaId, BLURHASH, JSON.stringify(variantsFor(userId, mediaId))]);

interface Draft { name?: string; category?: string; price?: number; media: string[]; options?: unknown; key?: string | null; description?: string | null }

const create = (sellerId: string, d: Draft) =>
  one('SELECT * FROM fn_create_product($1, $2, $3, $4, $5, true, $6, $7, $8, $9)',
    [sellerId, d.name ?? 'Kitenge dress', d.category ?? 'FASHION', d.description ?? 'Cotton, size M', d.price ?? 45000,
      d.media, JSON.stringify(d.options ?? [{ label: null, stock: 3 }]), d.key ?? null, d.key ? 'a'.repeat(64) : null]);

const update = (sellerId: string, productId: string, d: Draft) =>
  one('SELECT * FROM fn_update_product($1, $2, $3, $4, $5, $6, true, $7, $8)',
    [sellerId, productId, d.name ?? 'Kitenge dress', d.category ?? 'FASHION', d.description ?? null, d.price ?? 45000,
      d.media, JSON.stringify(d.options ?? [{ label: null, stock: 3 }])]);

const shops = (viewer: string, opts: { seller?: string; category?: string; query?: string } = {}) =>
  q('SELECT * FROM fn_get_shop_products($1, $2, $3, $4, NULL, NULL, 50)',
    [viewer, opts.seller ?? null, opts.category ?? null, opts.query ?? null]);
const product = (viewer: string, id: string) => one('SELECT * FROM fn_get_product($1, $2)', [viewer, id]);

/** A seller with one product on sale (its photo processed). */
async function onSale(name = 'Kitenge dress') {
  const seller = await makeSeller();
  const media = await photo(seller.id);
  const made = await create(seller.id, { name, media: [media] });
  await ready(seller.id, media);
  return { seller, productId: made.product_id as string, media };
}

describe('fn_create_product (BR-SH-04)', () => {
  it('an approved seller lists a product; Shops shows it once a photo is ready', async () => {
    const [seller, buyer] = [await makeSeller(), await createUser()];
    const media = [await photo(seller.id), await photo(seller.id)];
    const made = await create(seller.id, { name: 'Kanga ya Bibi', media, options: [{ label: 'Red', stock: 2 }, { label: 'Blue', stock: 0 }] });
    expect(made).toMatchObject({ media_to_process: media, replayed: false });
    expect((await shops(buyer.id, { seller: seller.id }))).toEqual([]);
    await expectJa(product(buyer.id, made.product_id), 'JA404', 'PRODUCT_NOT_FOUND');
    expect((await product(seller.id, made.product_id)).media.map((m: Row) => m.status)).toEqual(['UPLOADED', 'UPLOADED']);

    await ready(seller.id, media[1]);
    const [listed] = await shops(buyer.id, { seller: seller.id });
    expect(listed).toMatchObject({ name: 'Kanga ya Bibi', price_tzs: '45000', in_stock: true, shop_name: seller.shop });
    expect(listed.cover.thumbKey).toContain(media[1]);
    const page = await product(buyer.id, made.product_id);
    expect(page).toMatchObject({ is_mine: false, hidden_reason: null, delivery_fee_tzs: '0', pickup_available: false });
    expect(page.media.map((m: Row) => m.id)).toEqual([media[1]]);
    expect(page.options.map((o: Row) => [o.label, o.stock])).toEqual([['Red', 2], ['Blue', 0]]);
  });

  it('a repeat with the same Idempotency-Key returns the first product', async () => {
    const seller = await makeSeller();
    const media = await photo(seller.id);
    const first = await create(seller.id, { media: [media], key: 'k-1' });
    const again = await create(seller.id, { media: [media], key: 'k-1' });
    expect(again).toEqual({ product_id: first.product_id, media_to_process: [], replayed: true });
  });

  it('refuses non-sellers, suspended shops and bad products', async () => {
    const [seller, admin, other] = [await makeSeller(), await createAdmin(), await createUser()];
    await expectJa(create(other.id, { media: [await photo(other.id)] }), 'JA403', 'NOT_A_SELLER');
    await expectJa(create(seller.id, { media: [await photo(seller.id)], price: 50 }), 'JA400', 'PRODUCT_INVALID');
    await expectJa(create(seller.id, { media: [await photo(seller.id)], name: 'x' }), 'JA400', 'PRODUCT_INVALID');
    await expectJa(create(seller.id, { media: [] }), 'JA400', 'PRODUCT_INVALID');
    await expectJa(create(seller.id, { media: [await photo(other.id)] }), 'JA404', 'MEDIA_NOT_FOUND');
    await expectJa(create(seller.id, { media: [await createUpload(seller.id)] }), 'JA400', 'MEDIA_NOT_ATTACHABLE');
    for (const options of [[], [{ label: 'A', stock: 1 }, { label: 'a', stock: 1 }], [{ label: 'A', stock: 1 }, { label: null, stock: 1 }],
      [{ label: null, stock: -1 }], [{ label: null, stock: 1.5 }], [{ label: null, stock: 'ten' }], [{ id: randomUUIDish(), label: null, stock: 1 }]]) {
      await expectJa(create(seller.id, { media: [await photo(seller.id)], options }), 'JA400', 'PRODUCT_OPTIONS_INVALID');
    }
    await expectSqlState(one(`SELECT * FROM fn_create_upload_intent($1, 'VIDEO', 'PRODUCT', 'video/mp4', 4000000)`, [seller.id]), '23514');

    await one(`SELECT * FROM fn_admin_set_seller_suspended($1, $2, true, 'Fakes')`, [admin, seller.id]);
    await expectJa(create(seller.id, { media: [await photo(seller.id)] }), 'JA403', 'SELLER_SUSPENDED');
  });
});

function randomUUIDish(): string {
  return '0190a000-0000-7000-8000-' + randomBytes(6).toString('hex');
}

describe('fn_update_product, pause and delete (BR-SH-04)', () => {
  it('keeps, adds and drops photos; options keep their ids and may swap labels', async () => {
    const { seller, productId, media } = await onSale();
    const first = await product(seller.id, productId);
    const [red] = first.options;
    await update(seller.id, productId, { media: [media], options: [{ id: red.id, label: 'Red', stock: 1 }, { label: 'Blue', stock: 4 }] });
    const named = (await product(seller.id, productId)).options;
    expect(named.map((o: Row) => [o.label, o.stock])).toEqual([['Red', 1], ['Blue', 4]]);
    expect(named[0].id).toBe(red.id);

    await update(seller.id, productId, { media: [media], options: [{ id: named[0].id, label: 'Blue', stock: 1 }, { id: named[1].id, label: 'Red', stock: 4 }] });
    expect((await product(seller.id, productId)).options.map((o: Row) => [o.id, o.label])).toEqual([[named[0].id, 'Blue'], [named[1].id, 'Red']]);

    const added = await photo(seller.id);
    const edited = await update(seller.id, productId, { name: 'Kitenge dress, long', media: [added], options: [{ id: named[1].id, label: 'Red', stock: 4 }] });
    expect(edited.media_to_process).toEqual([added]);
    expect((await one('SELECT status FROM media_assets WHERE id = $1', [media], owner)).status).toBe('DELETED');
    expect(await q('SELECT label FROM product_options WHERE product_id = $1 AND removed_at IS NOT NULL', [productId], owner)).toHaveLength(1);
    const other = await makeSeller();
    await expectJa(update(other.id, productId, { media: [await photo(other.id)] }), 'JA404', 'PRODUCT_NOT_FOUND');
  });

  it('pausing takes it off sale; deleting removes it and its photos', async () => {
    const { seller, productId, media } = await onSale();
    const buyer = await createUser();
    expect(await one('SELECT * FROM fn_set_product_paused($1, $2, true)', [seller.id, productId])).toMatchObject({ status: 'PAUSED' });
    expect(await shops(buyer.id, { seller: seller.id })).toEqual([]);
    await expectJa(product(buyer.id, productId), 'JA404', 'PRODUCT_NOT_FOUND');
    expect((await q('SELECT * FROM fn_get_my_products($1, NULL, NULL, 20)', [seller.id]))[0]).toMatchObject({ status: 'PAUSED', stock_total: 3, option_count: 0 });
    await one('SELECT * FROM fn_set_product_paused($1, $2, false)', [seller.id, productId]);
    expect(await shops(buyer.id, { seller: seller.id })).toHaveLength(1);

    await one('SELECT * FROM fn_delete_product($1, $2)', [seller.id, productId]);
    expect(await q('SELECT * FROM fn_get_my_products($1, NULL, NULL, 20)', [seller.id])).toEqual([]);
    expect((await one('SELECT status FROM media_assets WHERE id = $1', [media], owner)).status).toBe('DELETED');
    await expectJa(product(seller.id, productId), 'JA404', 'PRODUCT_NOT_FOUND');
    await expectJa(one('SELECT * FROM fn_delete_product($1, $2)', [seller.id, productId]), 'JA404', 'PRODUCT_NOT_FOUND');
  });
});

describe('Shops (BR-SH-01, D-17)', () => {
  it('filters by category and by the product or shop name', async () => {
    const { seller, productId } = await onSale(`Sabuni ${randomBytes(3).toString('hex')}`);
    const viewer = await createUser();
    const name = (await product(viewer.id, productId)).name;
    expect((await shops(viewer.id, { query: name.toUpperCase() })).map((r) => r.product_id)).toEqual([productId]);
    expect((await shops(viewer.id, { query: seller.shop })).map((r) => r.product_id)).toEqual([productId]);
    expect((await shops(viewer.id, { category: 'BOOKS', seller: seller.id }))).toEqual([]);
    expect(await one('SELECT * FROM fn_get_shop($1, $2)', [viewer.id, seller.id])).toMatchObject({ shop_name: seller.shop, products_on_sale: 1, is_mine: false });
  });

  it('a block either way, a suspended shop or a suspended account hide the products', async () => {
    const { seller, productId } = await onSale();
    const [blocked, viewer, admin] = [await createUser(), await createUser(), await createAdmin()];
    await block(seller.id, blocked.id);
    expect(await shops(blocked.id, { seller: seller.id })).toEqual([]);
    await expectJa(product(blocked.id, productId), 'JA404', 'PRODUCT_NOT_FOUND');
    await expectJa(one('SELECT * FROM fn_get_shop($1, $2)', [blocked.id, seller.id]), 'JA404', 'SHOP_NOT_FOUND');

    await one(`SELECT * FROM fn_admin_set_seller_suspended($1, $2, true, 'Fakes')`, [admin, seller.id]);
    expect(await shops(viewer.id, { seller: seller.id })).toEqual([]);
    await expectJa(one('SELECT * FROM fn_get_shop($1, $2)', [viewer.id, seller.id]), 'JA404', 'SHOP_NOT_FOUND');
    expect(await one('SELECT * FROM fn_get_shop($1, $2)', [seller.id, seller.id])).toMatchObject({ suspended: true, products_on_sale: 0 });
    expect(await product(seller.id, productId)).toMatchObject({ is_mine: true, shop_suspended: true });
    await one('SELECT * FROM fn_set_product_paused($1, $2, true)', [seller.id, productId]);
  });
});

describe('reports and the portal (BR-SH-15)', () => {
  it('a product is reported, the admin hides it with the report closed, the seller sees why', async () => {
    const { seller, productId } = await onSale();
    const [buyer, admin] = [await createUser(), await createAdmin()];
    await expectJa(one(`SELECT * FROM fn_submit_report($1, 'PRODUCT', $2, 'FALSE_INFORMATION', NULL)`, [seller.id, productId]), 'JA422', 'CANNOT_REPORT_SELF');
    const report = await one(`SELECT * FROM fn_submit_report($1, 'PRODUCT', $2, 'FALSE_INFORMATION', 'Fake brand')`, [buyer.id, productId]);
    expect(report.created).toBe(true);

    const queue = await q(`SELECT * FROM fn_admin_list_reports($1, NULL, 'PRODUCT', NULL, NULL, 50)`, [admin]);
    const row = queue.find((r) => r.report_id === report.report_id);
    expect(row).toMatchObject({ target_product_id: productId, reported_user_id: seller.id, open_reports_on_target: 1 });
    expect(row?.target_thumb_key).toContain('thumb');
    const detail = await one('SELECT * FROM fn_admin_get_report($1, $2)', [admin, report.report_id]);
    expect(detail.target).toMatchObject({ productId, shopName: seller.shop, priceTzs: 45000 });

    const reported = await q(`SELECT * FROM fn_admin_list_products($1, 'REPORTED', $2, NULL, NULL, 50)`, [admin, seller.username]);
    expect(reported.map((r) => r.product_id)).toEqual([productId]);
    await expectJa(q(`SELECT * FROM fn_admin_list_products($1, 'NOPE', NULL, NULL, NULL, 50)`, [admin]), 'JA400', 'INVALID_FILTER');

    await one(`SELECT * FROM fn_admin_set_product_hidden($1, $2, true, 'Counterfeit', $3)`, [admin, productId, report.report_id]);
    expect((await one('SELECT status FROM reports WHERE id = $1', [report.report_id], owner)).status).toBe('RESOLVED');
    await expectJa(product(buyer.id, productId), 'JA404', 'PRODUCT_NOT_FOUND');
    expect(await product(seller.id, productId)).toMatchObject({ hidden_reason: 'Counterfeit' });
    expect((await q('SELECT * FROM fn_get_my_products($1, NULL, NULL, 20)', [seller.id]))[0].hidden_reason).toBe('Counterfeit');
    await expectJa(one(`SELECT * FROM fn_admin_set_product_hidden($1, $2, true, 'Again')`, [admin, productId]), 'JA409', 'INVALID_STATE');
    const page = await one('SELECT * FROM fn_admin_get_product($1, $2)', [admin, productId]);
    expect(page.history.map((h: Row) => h.action)).toEqual(['HIDE_PRODUCT']);
    expect((await q(`SELECT * FROM fn_admin_list_products($1, 'HIDDEN', $2, NULL, NULL, 50)`, [admin, seller.username])).length).toBe(1);

    await one(`SELECT * FROM fn_admin_set_product_hidden($1, $2, false, 'Seller sent receipts')`, [admin, productId]);
    expect((await product(buyer.id, productId)).product_id).toBe(productId);
  });

  it('the app role reads none of the product tables', async () => {
    await expectSqlState(q('SELECT * FROM products LIMIT 1'), '42501');
    await expectSqlState(q('SELECT * FROM product_options LIMIT 1'), '42501');
    await expectSqlState(q('SELECT * FROM product_media LIMIT 1'), '42501');
  });
});
