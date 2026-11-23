// The buyer's 4-digit handover code (design §9.4; security doc SP-16). Made by the API when an order is
// paid: the database keeps only an HMAC of it (keyed here, so a database copy cannot be guessed
// offline) and a sealed copy the buyer's app reads until delivery. Never logged.
import { Injectable } from '@nestjs/common';
import { AppConfig } from '../../config/app-config.js';
import { SecretBox } from '../../infrastructure/crypto/secret-box.js';
import { hmacHex, randomDigits } from '../../infrastructure/crypto/tokens.js';
import type { HandoverSecret } from '../../infrastructure/db-procedures/payments.procedures.js';

const HMAC_LABEL = ':handover-code';
const SEAL_LABEL = ':handover-code-seal';

@Injectable()
export class HandoverCodes {
  private readonly key: string;
  private readonly box: SecretBox;

  constructor(config: AppConfig) {
    this.key = config.authCodeSecret + HMAC_LABEL;
    this.box = new SecretBox(config.admin.totpKey + SEAL_LABEL);
  }

  /** A new code for an order that may be paid now; the procedure uses it only if it pays the order. */
  make(): HandoverSecret {
    const code = randomDigits(4);
    return { hashHex: this.hash(code), sealHex: this.box.seal(code).toString('hex') };
  }

  /** What the agent typed, as the procedure compares it. */
  hash(code: string): string {
    return hmacHex(this.key, code);
  }

  open(sealed: Buffer): string {
    return this.box.open(sealed);
  }
}
