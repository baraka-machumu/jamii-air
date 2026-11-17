// The catalogue (Kidili K6b, BR-SH-01, 04, 05). Rules live in the procedures (Schema §28); this layer
// checks new uploads exist (MD-02), shapes responses (camelCase, media URLs) and enqueues the photos
// after the call commits (SP-09).
import { Injectable } from '@nestjs/common';
import { idempotency } from '../../common/idempotency/idempotency-key.js';
import { clampLimit, decodeCursor, type Page, toPage } from '../../common/pagination/cursor.js';
import {
  type MyProductRow, type ProductInput, type ProductRow, type ShopProductRow, ShopsProcedures,
} from '../../infrastructure/db-procedures/shops.procedures.js';
import { MediaJobs } from '../../infrastructure/queue/queue.module.js';
import { MediaUrls } from '../../infrastructure/storage/media-urls.js';
import { MediaService } from '../media/media.service.js';
import type {
  MyProduct, Product, ProductCover, ProductDto, ProductOption, ProductPhoto, ProductState, Shop, ShopProduct, ShopProductsQuery,
} from './shops.dto.js';

/** fn__product_media's elements and fn__product_cover. */
interface PhotoJson {
  id: string;
  status: string;
  blurhash: string | null;
  feedKey: string | null;
  thumbKey: string | null;
  width: number | null;
  height: number | null;
}
type CoverJson = Omit<PhotoJson, 'id' | 'status'>;

@Injectable()
export class ShopsService {
  constructor(
    private readonly procedures: ShopsProcedures,
    private readonly urls: MediaUrls,
    private readonly media: MediaService,
    private readonly mediaJobs: MediaJobs,
  ) {}

  async create(viewerId: string, dto: ProductDto, idempotencyKey: string | undefined): Promise<Product> {
    const input = toInput(dto);
    const { key, requestHash } = idempotency(idempotencyKey, input);
    for (const mediaId of input.mediaIds) await this.media.assertUploaded(viewerId, mediaId);
    const created = await this.procedures.create(viewerId, input, key, requestHash);
    // After commit (SP-09). A replay enqueues nothing; a lost media job is requeued by maintenance.
    for (const mediaId of created.mediaToProcess) await this.mediaJobs.process(mediaId);
    return this.get(viewerId, created.productId);
  }

  async update(viewerId: string, productId: string, dto: ProductDto): Promise<Product> {
    const input = toInput(dto);
    for (const mediaId of input.mediaIds) await this.media.assertUploaded(viewerId, mediaId);
    const updated = await this.procedures.update(viewerId, productId, input);
    for (const mediaId of updated.mediaToProcess) await this.mediaJobs.process(mediaId);
    return this.get(viewerId, productId);
  }

  setPaused(viewerId: string, productId: string, paused: boolean): Promise<ProductState> {
    return this.procedures.setPaused(viewerId, productId, paused);
  }

  delete(viewerId: string, productId: string): Promise<void> {
    return this.procedures.delete(viewerId, productId);
  }

  async list(viewerId: string, q: ShopProductsQuery): Promise<Page<ShopProduct>> {
    const size = clampLimit(q.limit);
    const rows = await this.procedures.list(viewerId,
      { sellerId: q.sellerId ?? null, category: q.category ?? null, query: q.q?.trim() || null }, decodeCursor(q.cursor), size);
    return toPage(rows, size, (r) => ({ time: r.created_at!, id: r.product_id! }), (r) => this.toCard(r));
  }

  async mine(viewerId: string, cursor?: string, limit?: number): Promise<Page<MyProduct>> {
    const size = clampLimit(limit);
    const rows = await this.procedures.mine(viewerId, decodeCursor(cursor), size);
    return toPage(rows, size, (r) => ({ time: r.created_at!, id: r.product_id! }), (r) => this.toMine(r));
  }

  async get(viewerId: string, productId: string): Promise<Product> {
    return this.toProduct(await this.procedures.get(viewerId, productId));
  }

  async shop(viewerId: string, sellerId: string): Promise<Shop> {
    const r = await this.procedures.shop(viewerId, sellerId);
    return {
      sellerId: r.seller_id!, username: r.username!, displayName: r.display_name, avatarUrl: this.urls.of(r.avatar_key),
      isVerified: r.is_verified ?? false, shopName: r.shop_name!, category: r.category!, region: r.region!,
      deliveryFeeTzs: r.delivery_fee_tzs ?? 0, offersPickup: r.offers_pickup ?? false, productsOnSale: r.products_on_sale ?? 0,
      isMine: r.is_mine ?? false, suspended: r.suspended ?? false,
    };
  }

  private cover(c: unknown): ProductCover | null {
    if (!c) return null;
    const j = c as CoverJson;
    return { url: this.urls.of(j.feedKey), thumbUrl: this.urls.of(j.thumbKey), blurhash: j.blurhash, width: j.width, height: j.height };
  }

  private toCard(r: ShopProductRow): ShopProduct {
    return {
      id: r.product_id!, name: r.name!, category: r.category!, priceTzs: r.price_tzs!, cover: this.cover(r.cover)!,
      inStock: r.in_stock ?? false, sellerId: r.seller_id!, sellerUsername: r.seller_username!, shopName: r.shop_name!,
      createdAt: r.created_at!.toISOString(),
    };
  }

  private toMine(r: MyProductRow): MyProduct {
    return {
      id: r.product_id!, name: r.name!, category: r.category!, priceTzs: r.price_tzs!, status: r.status!,
      hiddenReason: r.hidden_reason, cover: this.cover(r.cover), photosProcessing: r.photos_processing ?? 0,
      stockTotal: r.stock_total ?? 0, optionCount: r.option_count ?? 0, createdAt: r.created_at!.toISOString(),
    };
  }

  private toProduct(r: ProductRow): Product {
    return {
      id: r.product_id!, name: r.name!, category: r.category!, description: r.description, priceTzs: r.price_tzs!,
      pickupAllowed: r.pickup_allowed ?? false, pickupAvailable: r.pickup_available ?? false, status: r.status!,
      hiddenReason: r.hidden_reason, isMine: r.is_mine ?? false, shopSuspended: r.shop_suspended ?? false,
      photos: ((r.media ?? []) as unknown as PhotoJson[]).map((m): ProductPhoto => ({
        id: m.id, status: m.status, blurhash: m.blurhash, url: this.urls.of(m.feedKey), thumbUrl: this.urls.of(m.thumbKey),
        width: m.width, height: m.height,
      })),
      options: (r.options ?? []) as unknown as ProductOption[],
      seller: {
        id: r.seller_id!, username: r.seller_username!, displayName: r.seller_display_name,
        avatarUrl: this.urls.of(r.seller_avatar_key), isVerified: r.seller_is_verified ?? false, shopName: r.shop_name!,
        region: r.shop_region!, deliveryFeeTzs: r.delivery_fee_tzs ?? 0,
      },
      createdAt: r.created_at!.toISOString(),
      updatedAt: r.updated_at!.toISOString(),
    };
  }
}

function toInput(dto: ProductDto): ProductInput {
  return {
    name: dto.name, category: dto.category, description: dto.description?.trim() || null, priceTzs: dto.priceTzs,
    pickupAllowed: dto.pickupAllowed, mediaIds: dto.mediaIds,
    options: dto.options.map((o) => ({ ...(o.id ? { id: o.id } : {}), label: o.label, stock: o.stock })),
  };
}
