// Sellers (Kidili K6a, BR-SH-02/03, NFR-11). Rules live in the procedures (Schema §27). This layer
// seals the NIDA number before it reaches the database (TRD §19.5) — with a key derived from
// ADMIN_TOTP_KEY and a fixed label, so it is not the TOTP key itself — checks the ID photo upload
// exists (MD-02), and enqueues its private processing after the call commits (SP-09).
import { Injectable } from '@nestjs/common';
import type { InputJsonObject } from '@prisma/client/runtime/client';
import { AppConfig } from '../../config/app-config.js';
import { SecretBox } from '../../infrastructure/crypto/secret-box.js';
import { type MySellerRow, SellersProcedures } from '../../infrastructure/db-procedures/sellers.procedures.js';
import { MediaJobs } from '../../infrastructure/queue/queue.module.js';
import { MediaService } from '../media/media.service.js';
import type { MySeller, SellerApplicationDto, SellerSettings, SellerSettingsDto } from './sellers.dto.js';

/** The label that makes the NIDA key differ from the TOTP key it is derived from. */
const NIDA_KEY_LABEL = '|seller-nida-v1';

@Injectable()
export class SellersService {
  private readonly box: SecretBox;

  constructor(
    config: AppConfig,
    private readonly procedures: SellersProcedures,
    private readonly media: MediaService,
    private readonly mediaJobs: MediaJobs,
  ) {
    this.box = new SecretBox(config.admin.totpKey + NIDA_KEY_LABEL);
  }

  async apply(viewerId: string, dto: SellerApplicationDto): Promise<MySeller> {
    await this.media.assertUploaded(viewerId, dto.idMediaId);
    const created = await this.procedures.submit(viewerId, {
      shopName: dto.shopName, category: dto.category, about: dto.about?.trim() || null, region: dto.region,
      payoutNetwork: dto.payoutNetwork, payoutMsisdn: dto.payoutMsisdn, legalName: dto.legalName,
      nidaSealed: this.box.seal(dto.nidaNumber), nidaLast4: dto.nidaNumber.slice(-4),
      idMediaId: dto.idMediaId, rulesAccepted: dto.rulesAccepted,
    });
    for (const mediaId of created.mediaToProcess) await this.mediaJobs.process(mediaId);
    return this.mine(viewerId);
  }

  async mine(viewerId: string): Promise<MySeller> {
    return toMySeller(await this.procedures.mine(viewerId));
  }

  updateSettings(viewerId: string, dto: SellerSettingsDto): Promise<SellerSettings> {
    const patch: Record<string, number | boolean> = {};
    if (dto.deliveryFeeTzs !== undefined) patch.deliveryFeeTzs = dto.deliveryFeeTzs;
    if (dto.offersPickup !== undefined) patch.offersPickup = dto.offersPickup;
    return this.procedures.updateSettings(viewerId, patch as InputJsonObject);
  }
}

function toMySeller(r: MySellerRow): MySeller {
  return {
    isSeller: r.is_seller ?? false,
    shop: r.is_seller ? {
      shopName: r.shop_name!, category: r.category!, region: r.region!, payoutNetwork: r.payout_network!,
      payoutMsisdn: r.payout_msisdn!, deliveryFeeTzs: r.delivery_fee_tzs ?? 0, offersPickup: r.offers_pickup ?? false,
      approvedAt: r.approved_at!.toISOString(), suspended: r.suspended ?? false, suspendedReason: r.suspended_reason,
    } : null,
    application: r.application_id ? {
      id: r.application_id, status: r.application_status!, shopName: r.application_shop_name!, reason: r.application_reason,
      appliedAt: r.applied_at!.toISOString(), reviewedAt: r.reviewed_at?.toISOString() ?? null,
    } : null,
  };
}
