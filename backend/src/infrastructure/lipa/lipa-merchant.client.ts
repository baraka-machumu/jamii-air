// The Lipa merchant system's login (Kidili K6a.2, TRD §19.5): Apply to sell starts by signing in to
// the applicant's Lipa merchant account, so Kidili knows the shop is a real merchant and takes the
// owner's name and NIDA number (`jamii_no`) from that account. POST `{ LipaCode, Passphrase }` →
//   { "Message": "Login successful", "Status": 0, "Error": false, "Data": { first_name, …, jamii_no, token } }
// A wrong password or an unknown code is HTTP 400 (seen live, 2026-11-18):
//   { "Message": "Incorrect LipaCode or passphrase. …", "Status": 1, "Error": true, "Data": [], "ErrorCode": "UNK-5031" }
// The passphrase goes straight through and is never kept or logged; nor is Lipa's own `token`.
//
// Three outcomes: the merchant (signed in), null (Lipa said no: a wrong code or password, or an
// account it will not sign in), or LipaUnavailableError (no answer, a 5xx, or an answer that is
// not Lipa's JSON) — the caller says "try again later" for that one, not "wrong password".
import { Injectable, Logger } from '@nestjs/common';
import { AppConfig } from '../../config/app-config.js';

const TIMEOUT_MS = 15_000;

/** A Lipa merchant account, as far as Kidili uses it. Empty and placeholder ("--") values are null. */
export interface LipaMerchant {
  /** The merchant's display name (`lipa_display_name`), e.g. "TJ NAFAKA". */
  displayName: string | null;
  /** First, middle and last name, as on the owner's ID. */
  legalName: string | null;
  /** `jamii_no`: the owner's 20-digit NIDA number. Null when it is not 20 digits. */
  nida: string | null;
  tin: string | null;
  /** Digits as Lipa has them, e.g. "255738045347". */
  phoneNumber: string | null;
  /** Where the merchant's money goes out: the number, the provider's name ("T-PESA") and type ("MNOs"). */
  cashOutNumber: string | null;
  cashOutProvider: string | null;
  cashOutProviderType: string | null;
  city: string | null;
}

export class LipaUnavailableError extends Error {
  constructor(reason: string) {
    super(`Lipa merchant login unavailable: ${reason}`);
    this.name = 'LipaUnavailableError';
  }
}

interface LipaResponse {
  Message?: unknown;
  Status?: unknown;
  Error?: unknown;
  ErrorCode?: unknown;
  Data?: Record<string, unknown> | unknown[] | null;
}

@Injectable()
export class LipaMerchantClient {
  private readonly logger = new Logger(LipaMerchantClient.name);

  constructor(private readonly config: AppConfig) {}

  get configured(): boolean {
    return this.config.lipa.merchantAuthUrl !== null;
  }

  async login(lipaCode: string, passphrase: string): Promise<LipaMerchant | null> {
    const url = this.config.lipa.merchantAuthUrl;
    if (!url) throw new LipaUnavailableError('LIPA_MERCHANT_SHOP_AUTH is not set');

    let res: Response;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ LipaCode: lipaCode, Passphrase: passphrase }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      throw new LipaUnavailableError(error instanceof Error ? error.message : String(error));
    }
    if (res.status >= 500) throw new LipaUnavailableError(`HTTP ${res.status}`);

    let body: LipaResponse;
    try {
      body = (await res.json()) as LipaResponse;
    } catch {
      throw new LipaUnavailableError(`HTTP ${res.status}, not JSON`);
    }
    if (typeof body !== 'object' || body === null || (body.Error === undefined && body.Status === undefined)) {
      throw new LipaUnavailableError(`HTTP ${res.status}, not a Lipa answer`);
    }

    const data = body.Data;
    if (body.Error !== false || body.Status !== 0 || typeof data !== 'object' || data === null || Array.isArray(data)) {
      // Lipa's own words, for whoever reads the logs; never the code's owner's details.
      this.logger.log(
        { status: res.status, lipaStatus: body.Status, lipaError: text(body.ErrorCode), lipaMessage: text(body.Message) },
        'Lipa merchant login refused',
      );
      return null;
    }

    const nida = text(data.jamii_no);
    return {
      displayName: text(data.lipa_display_name),
      legalName: [data.first_name, data.middle_name, data.last_name].map(text).filter(Boolean).join(' ') || null,
      nida: nida && /^[0-9]{20}$/.test(nida) ? nida : null,
      tin: text(data.tin),
      phoneNumber: text(data.phone_number),
      cashOutNumber: text(data.cashout_client_no),
      cashOutProvider: text(data.cash_out_fsp_name),
      cashOutProviderType: text(data.cash_out_fsp_type),
      city: text(data.business_city),
    };
  }
}

/** A trimmed string with single spaces, or null for nothing, "--" and "null". */
function text(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const s = String(value).trim().replace(/\s+/g, ' ');
  return s === '' || /^-+$/.test(s) || s.toLowerCase() === 'null' ? null : s;
}
