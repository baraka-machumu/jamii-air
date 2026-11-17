import { Injectable } from '@nestjs/common';
import { adminGetProduct } from '../../generated/prisma/sql/adminGetProduct.js';
import { adminListProducts } from '../../generated/prisma/sql/adminListProducts.js';
import { adminSetProductHidden } from '../../generated/prisma/sql/adminSetProductHidden.js';
import { createProduct } from '../../generated/prisma/sql/createProduct.js';
import { deleteProduct } from '../../generated/prisma/sql/deleteProduct.js';
import { getMyProducts } from '../../generated/prisma/sql/getMyProducts.js';
import { getProduct } from '../../generated/prisma/sql/getProduct.js';
import { getShop } from '../../generated/prisma/sql/getShop.js';
import { getShopProducts } from '../../generated/prisma/sql/getShopProducts.js';
import { setProductPaused } from '../../generated/prisma/sql/setProductPaused.js';
import { updateProduct } from '../../generated/prisma/sql/updateProduct.js';
import type { Cursor } from '../../common/pagination/cursor.js';
import { ProcedureRunner } from './procedure-runner.js';

export type ShopProductRow = getShopProducts.Result;
export type MyProductRow = getMyProducts.Result;
export type ProductRow = getProduct.Result;
export type ShopRow = getShop.Result;

/** What New product and Edit product send (BR-SH-04). */
export interface ProductInput {
  name: string;
  category: string;
  description: string | null;
  priceTzs: number;
  pickupAllowed: boolean;
  mediaIds: string[];
  options: { id?: string; label: string | null; stock: number }[];
}

/** The catalogue (Schema §28, Kidili K6b). */
@Injectable()
export class ShopsProcedures {
  constructor(private readonly db: ProcedureRunner) {}

  async create(viewerId: string, p: ProductInput, idempotencyKey: string | null, requestHash: string | null) {
    const row = await this.db.one('fn_create_product', createProduct(viewerId, p.name, p.category, p.description, p.priceTzs,
      p.pickupAllowed, JSON.stringify(p.mediaIds), JSON.stringify(p.options), idempotencyKey, requestHash));
    return { productId: row.product_id!, mediaToProcess: row.media_to_process ?? [], replayed: row.replayed ?? false };
  }

  async update(viewerId: string, productId: string, p: ProductInput) {
    const row = await this.db.one('fn_update_product', updateProduct(viewerId, productId, p.name, p.category, p.description,
      p.priceTzs, p.pickupAllowed, JSON.stringify(p.mediaIds), JSON.stringify(p.options)));
    return { productId: row.product_id!, mediaToProcess: row.media_to_process ?? [] };
  }

  async setPaused(viewerId: string, productId: string, paused: boolean) {
    const row = await this.db.one('fn_set_product_paused', setProductPaused(viewerId, productId, paused));
    return { id: row.product_id!, status: row.status! };
  }

  async delete(viewerId: string, productId: string): Promise<void> {
    await this.db.one('fn_delete_product', deleteProduct(viewerId, productId));
  }

  list(viewerId: string, f: { sellerId: string | null; category: string | null; query: string | null },
    cursor: Cursor | undefined, limit: number): Promise<ShopProductRow[]> {
    return this.db.rows('fn_get_shop_products', getShopProducts(viewerId, f.sellerId, f.category, f.query,
      cursor?.time ?? null, cursor?.id ?? null, limit));
  }

  mine(viewerId: string, cursor: Cursor | undefined, limit: number): Promise<MyProductRow[]> {
    return this.db.rows('fn_get_my_products', getMyProducts(viewerId, cursor?.time ?? null, cursor?.id ?? null, limit));
  }

  get(viewerId: string, productId: string): Promise<ProductRow> {
    return this.db.one('fn_get_product', getProduct(viewerId, productId));
  }

  shop(viewerId: string, sellerId: string): Promise<ShopRow> {
    return this.db.one('fn_get_shop', getShop(viewerId, sellerId));
  }

  // ── Admin (App Flow §16.11, Products) ──

  adminList(adminId: string, filter: string | null, query: string | null, cursor: Cursor | undefined, limit: number) {
    return this.db.rows('fn_admin_list_products',
      adminListProducts(adminId, filter, query, cursor?.time ?? null, cursor?.id ?? null, limit));
  }

  adminGet(adminId: string, productId: string) {
    return this.db.one('fn_admin_get_product', adminGetProduct(adminId, productId));
  }

  adminSetHidden(adminId: string, productId: string, hidden: boolean, note: string, reportId: string | null) {
    return this.db.one('fn_admin_set_product_hidden', adminSetProductHidden(adminId, productId, hidden, note, reportId));
  }
}
