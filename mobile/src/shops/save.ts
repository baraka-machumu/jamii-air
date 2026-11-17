// Saving New product and Edit product (App Flow §16.9 step 2; BR-SH-04, Kidili K6b). The photos are
// kept in the order the seller arranged them: a photo the product already has goes back by its id,
// a new one is made upright and ≤ 2048 px and uploaded with purpose PRODUCT first. Then the whole
// product is sent: POST /products with an Idempotency-Key (a retry after a dropped connection is the
// same product) or PUT /products/:id. Shops and My shop are fetched again.
import type { QueryClient } from '@tanstack/react-query';
import { api, call } from '@/api/client';
import { type Product, refreshShops } from '@/api/shops';
import type { PickedImage } from '@/media/pickImage';
import { type OnProgress, prepareImage, uploadImage } from '@/media/upload';

/** A photo on the form: one the product has (by id), or one just picked on the phone. */
export type DraftPhoto = { kind: 'kept'; id: string; uri: string | null } | { kind: 'new'; key: string; picked: PickedImage };

export interface DraftOption {
  /** The option's id when the product already has it, so carts and orders follow it. */
  id?: string;
  label: string;
  stock: number;
}

export interface ProductDraft {
  name: string;
  category: string;
  description: string;
  priceTzs: number;
  pickupAllowed: boolean;
  photos: DraftPhoto[];
  /** With options: the named ones. Without: one option with no label and this stock. */
  options: DraftOption[] | { stock: number; id?: string };
}

export function newProductKey(): string {
  return `product-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** The body the API takes, once the new photos have their media ids. */
export function productBody(draft: ProductDraft, mediaIds: string[]) {
  const options = Array.isArray(draft.options)
    ? draft.options.map((o) => ({ ...(o.id && { id: o.id }), label: o.label.trim(), stock: o.stock }))
    : [{ ...(draft.options.id && { id: draft.options.id }), label: null, stock: draft.options.stock }];
  const description = draft.description.trim();
  return {
    name: draft.name.trim(), category: draft.category as Product['category'], description: description || null,
    priceTzs: draft.priceTzs, pickupAllowed: draft.pickupAllowed, mediaIds, options,
  };
}

/** Uploads the new photos and creates or updates the product; resolves to the saved product. */
export async function saveProduct(queryClient: QueryClient, draft: ProductDraft, target: { id: string } | { key: string },
  onProgress?: OnProgress): Promise<Product> {
  const fresh = draft.photos.filter((p) => p.kind === 'new').length;
  let done = 0;
  const mediaIds: string[] = [];
  for (const photo of draft.photos) {
    if (photo.kind === 'kept') { mediaIds.push(photo.id); continue; }
    const prepared = await prepareImage(photo.picked.uri, photo.picked.width, photo.picked.height);
    mediaIds.push(await uploadImage(prepared, 'PRODUCT', { onProgress: (f) => onProgress?.((done + f) / fresh) }));
    done += 1;
  }

  const body = productBody(draft, mediaIds);
  const saved = 'id' in target
    ? await call(api.PUT('/api/v1/products/{id}', { params: { path: { id: target.id } }, body }))
    : await call(api.POST('/api/v1/products', { headers: { 'Idempotency-Key': target.key }, body }));
  refreshShops(queryClient, saved.id);
  return saved;
}
