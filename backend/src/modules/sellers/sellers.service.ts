// Sellers (Kidili K6a, K6a.2, BR-SH-02/03, NFR-11). Rules live in the procedures (Schema §27, §29).
// This layer seals the NIDA number before it reaches the database (TRD §19.5) — with a key derived
// from ADMIN_TOTP_KEY and a fixed label, so it is not the TOTP key itself — checks the ID photo
// upload exists (MD-02), and enqueues its private processing after the call commits (SP-09).
//
// Apply to sell starts with the applicant's Lipa merchant account (K6a.2): checkMerchant signs in
// to Lipa with the code and password (the password is passed through, never kept) and answers with
// what the form can start from, plus a merchant token: the account as Lipa gave it, sealed (another
// derived key), bound to the viewer and good for 30 minutes. The application carries the token, so
// the name and NIDA number it is sent with are Lipa's, not whatever the phone says. Five refused
// sign-ins to one Lipa code in an hour stop further tries for that code (Lipa's own lock-out is not
// Kidili's to trip).
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { InputJsonObject } from '@prisma/client/runtime/client';
import type { Redis } from 'ioredis';
import { ApiError } from '../../common/errors/api-error.js';
import { AppConfig } from '../../config/app-config.js';
import { SecretBox } from '../../infrastructure/crypto/secret-box.js';
import { type MySellerRow, SellersProcedures } from '../../infrastructure/db-procedures/sellers.procedures.js';
import { type LipaMerchant, LipaMerchantClient, LipaUnavailableError } from '../../infrastructure/lipa/lipa-merchant.client.js';
import { MediaJobs, REDIS } from '../../infrastructure/queue/queue.module.js';
import { MediaService } from '../media/media.service.js';
import {
  type MerchantCheck, type MerchantCheckDto, type MySeller, PAYOUT_NETWORKS, type SellerApplicationDto, type SellerSettings,
  type SellerSettingsDto,
} from './sellers.dto.js';

/** The label that makes the NIDA key differ from the TOTP key it is derived from. */
const NIDA_KEY_LABEL = '|seller-nida-v1';
/** The same for merchant tokens. */
const MERCHANT_KEY_LABEL = '|lipa-merchant-v1';
const MERCHANT_TOKEN_TTL_MS = 30 * 60_000;
const MAX_REFUSED = 5;
const REFUSED_WINDOW_S = 3600;

type PayoutNetwork = (typeof PAYOUT_NETWORKS)[number];

/** A merchant token's contents: who checked, until when, and the Lipa account. */
interface MerchantClaim {
  u: string;
  x: number;
  code: string;
  name: string | null;
  tin: string | null;
  legalName: string | null;
  nida: string | null;
}

@Injectable()
export class SellersService {
  private readonly logger = new Logger(SellersService.name);
  private readonly box: SecretBox;
  private readonly merchantBox: SecretBox;

  constructor(
    config: AppConfig,
    private readonly procedures: SellersProcedures,
    private readonly media: MediaService,
    private readonly mediaJobs: MediaJobs,
    private readonly lipa: LipaMerchantClient,
    @Inject(REDIS) private readonly redis: Redis,
  ) {
    this.box = new SecretBox(config.admin.totpKey + NIDA_KEY_LABEL);
    this.merchantBox = new SecretBox(config.admin.totpKey + MERCHANT_KEY_LABEL);
  }

  async checkMerchant(viewerId: string, dto: MerchantCheckDto): Promise<MerchantCheck> {
    // Can this person apply, and is the Lipa account free? Before asking Lipa anything.
    await this.procedures.checkMerchant(viewerId, dto.lipaCode);
    const refusedKey = `lipa:refused:${dto.lipaCode}`;
    if (Number(await this.redis.get(refusedKey)) >= MAX_REFUSED) throw new ApiError(429, 'RATE_LIMITED');

    let merchant: LipaMerchant | null;
    try {
      merchant = await this.lipa.login(dto.lipaCode, dto.passphrase);
    } catch (error) {
      if (!(error instanceof LipaUnavailableError)) throw error;
      this.logger.warn(error.message);
      throw new ApiError(503, 'MERCHANT_UNAVAILABLE');
    }
    if (!merchant) {
      await this.redis.multi().incr(refusedKey).expire(refusedKey, REFUSED_WINDOW_S, 'NX').exec();
      throw new ApiError(422, 'MERCHANT_LOGIN_FAILED');
    }
    await this.redis.del(refusedKey);

    const legalName = merchant.legalName && merchant.legalName.length >= 3 && merchant.legalName.length <= 100 ? merchant.legalName : null;
    const expiresAt = Date.now() + MERCHANT_TOKEN_TTL_MS;
    const claim: MerchantClaim = {
      u: viewerId, x: expiresAt, code: dto.lipaCode, name: merchant.displayName?.slice(0, 100) ?? null,
      tin: merchant.tin && merchant.tin.length <= 20 ? merchant.tin : null, legalName, nida: merchant.nida,
    };
    const payoutNetwork = payoutNetworkOf(merchant.cashOutProvider);
    const region = merchant.city && merchant.city.length >= 2 ? merchant.city.slice(0, 40) : null;
    return {
      merchantToken: this.merchantBox.seal(JSON.stringify(claim)).toString('base64url'),
      expiresAt: new Date(expiresAt).toISOString(),
      lipaCode: dto.lipaCode,
      lipaName: claim.name,
      legalName,
      nidaLast4: merchant.nida?.slice(-4) ?? null,
      region,
      payoutNetwork,
      payoutMsisdn: (payoutNetwork ? msisdnOf(merchant.cashOutNumber) : null) ?? msisdnOf(merchant.phoneNumber),
    };
  }

  async apply(viewerId: string, dto: SellerApplicationDto): Promise<MySeller> {
    const merchant = this.openMerchantToken(dto.merchantToken, viewerId);
    const legalName = merchant.legalName ?? dto.legalName?.trim();
    const nida = merchant.nida ?? dto.nidaNumber;
    if (!legalName || legalName.length < 3 || !nida) throw new ApiError(400, 'APPLICATION_INVALID');

    await this.media.assertUploaded(viewerId, dto.idMediaId);
    const created = await this.procedures.submit(viewerId, {
      shopName: dto.shopName, category: dto.category, about: dto.about?.trim() || null, region: dto.region,
      payoutNetwork: dto.payoutNetwork, payoutMsisdn: dto.payoutMsisdn, legalName,
      nidaSealed: this.box.seal(nida), nidaLast4: nida.slice(-4),
      idMediaId: dto.idMediaId, rulesAccepted: dto.rulesAccepted,
      lipaCode: merchant.code, lipaName: merchant.name, lipaTin: merchant.tin,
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

  /** The Lipa account a merchant token names, if it is the viewer's and not expired; else 422. */
  private openMerchantToken(token: string, viewerId: string): MerchantClaim {
    let claim: MerchantClaim | undefined;
    try {
      claim = JSON.parse(this.merchantBox.open(Buffer.from(token, 'base64url'))) as MerchantClaim;
    } catch {
      claim = undefined;
    }
    if (!claim || claim.u !== viewerId || !(claim.x > Date.now())) throw new ApiError(422, 'MERCHANT_CHECK_EXPIRED');
    return claim;
  }
}

/** The payout network Lipa's cash-out provider is, when Kidili pays to it (M-Pesa, Mixx, Airtel Money). */
export function payoutNetworkOf(provider: string | null): PayoutNetwork | null {
  const p = (provider ?? '').toUpperCase().replace(/[^A-Z]/g, '');
  if (p.includes('MPESA') || p.includes('VODACOM')) return 'MPESA';
  if (p.includes('TIGO') || p.includes('MIXX') || p.includes('YAS')) return 'MIXX';
  if (p.includes('AIRTEL')) return 'AIRTEL_MONEY';
  return null;
}

/** "255738045347", "0738045347" or "738045347" → "+255738045347"; null when not a 06x/07x mobile number. */
export function msisdnOf(raw: string | null): string | null {
  const digits = (raw ?? '').replace(/\D/g, '');
  const local = digits.startsWith('255') ? digits.slice(3) : digits.startsWith('0') ? digits.slice(1) : digits;
  return /^[67][0-9]{8}$/.test(local) ? `+255${local}` : null;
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
