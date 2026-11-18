import { Injectable } from '@nestjs/common';
import type { InputJsonObject } from '@prisma/client/runtime/client';
import { adminDecideSellerApplication } from '../../generated/prisma/sql/adminDecideSellerApplication.js';
import { adminGetSellerApplication } from '../../generated/prisma/sql/adminGetSellerApplication.js';
import { adminGetSellerIdPhoto } from '../../generated/prisma/sql/adminGetSellerIdPhoto.js';
import { adminListSellerApplications } from '../../generated/prisma/sql/adminListSellerApplications.js';
import { adminSetSellerSuspended } from '../../generated/prisma/sql/adminSetSellerSuspended.js';
import { checkSellerMerchant } from '../../generated/prisma/sql/checkSellerMerchant.js';
import { getMySeller } from '../../generated/prisma/sql/getMySeller.js';
import { submitSellerApplication } from '../../generated/prisma/sql/submitSellerApplication.js';
import { updateSellerSettings } from '../../generated/prisma/sql/updateSellerSettings.js';
import type { Cursor } from '../../common/pagination/cursor.js';
import { ProcedureRunner } from './procedure-runner.js';

export type MySellerRow = getMySeller.Result;

export interface SellerApplicationInput {
  shopName: string;
  category: string;
  about: string | null;
  region: string;
  payoutNetwork: string;
  payoutMsisdn: string;
  legalName: string;
  nidaSealed: Buffer;
  nidaLast4: string;
  idMediaId: string;
  rulesAccepted: boolean;
  /** The Lipa merchant account the API signed in to (K6a.2). */
  lipaCode: string;
  lipaName: string | null;
  lipaTin: string | null;
}

/** Sellers (Schema §27, §29; Kidili K6a, K6a.2). */
@Injectable()
export class SellersProcedures {
  constructor(private readonly db: ProcedureRunner) {}

  async submit(viewerId: string, a: SellerApplicationInput) {
    const row = await this.db.one('fn_submit_seller_application', submitSellerApplication(viewerId, a.shopName, a.category, a.about,
      a.region, a.payoutNetwork, a.payoutMsisdn, a.legalName, a.nidaSealed.toString('hex'), a.nidaLast4, a.idMediaId, a.rulesAccepted,
      a.lipaCode, a.lipaName, a.lipaTin));
    return { applicationId: row.application_id!, mediaToProcess: row.media_to_process ?? [] };
  }

  /** Raises ALREADY_SELLER, APPLICATION_PENDING or MERCHANT_IN_USE when this person may not apply with this Lipa code. */
  async checkMerchant(viewerId: string, lipaCode: string): Promise<void> {
    await this.db.one('fn_check_seller_merchant', checkSellerMerchant(viewerId, lipaCode));
  }

  mine(viewerId: string): Promise<MySellerRow> {
    return this.db.one('fn_get_my_seller', getMySeller(viewerId));
  }

  async updateSettings(viewerId: string, patch: InputJsonObject) {
    const row = await this.db.one('fn_update_seller_settings', updateSellerSettings(viewerId, patch));
    return { deliveryFeeTzs: row.delivery_fee_tzs ?? 0, offersPickup: row.offers_pickup ?? false };
  }

  // ── Admin (App Flow §16.11, Seller applications) ──

  listApplications(adminId: string, status: string, cursor: Cursor | undefined, limit: number) {
    return this.db.rows('fn_admin_list_seller_applications',
      adminListSellerApplications(adminId, status, cursor?.time ?? null, cursor?.id ?? null, limit));
  }

  getApplication(adminId: string, applicationId: string) {
    return this.db.one('fn_admin_get_seller_application', adminGetSellerApplication(adminId, applicationId));
  }

  async idPhotoKey(adminId: string, applicationId: string): Promise<string | null> {
    return (await this.db.one('fn_admin_get_seller_id_photo', adminGetSellerIdPhoto(adminId, applicationId))).object_key;
  }

  decide(adminId: string, applicationId: string, approve: boolean, note: string) {
    return this.db.one('fn_admin_decide_seller_application', adminDecideSellerApplication(adminId, applicationId, approve, note));
  }

  setSuspended(adminId: string, userId: string, suspended: boolean, note: string) {
    return this.db.one('fn_admin_set_seller_suspended', adminSetSellerSuspended(adminId, userId, suspended, note));
  }
}
