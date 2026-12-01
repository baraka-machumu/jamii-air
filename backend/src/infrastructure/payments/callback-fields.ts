// Reading a decrypted gateway callback (integration §4.6). Two shapes reach the ordering platform,
// and Kidili accepts both: the gateway's envelope { Status, Error, Message, Data: { … } } and the
// older flat snake_case one. Each field is read from the first name present.

export type Outcome = 'SUCCESS' | 'FAILED' | 'PENDING';

export interface CallbackFields {
  /** The callback's own reference: the idempotency key (SP-04). */
  reference: string | null;
  /** Ours (KDL-…) or the gateway's (jamiiSrvBillRef). */
  billReference: string | null;
  outcome: Outcome;
  amountTzs: number | null;
  merchantCode: string | null;
  transactionRef: string | null;
  resultCode: string | null;
  resultMessage: string | null;
  /** For the signature: from the top level or under Data. */
  clientId: string | null;
  timestamp: number | null;
  checksum: string | null;
}

const SUCCESS_WORDS = new Set(['SUCCESS', 'SUCCESSFUL', 'COMPLETED', 'PAID']);
const FAILURE_WORDS = new Set(['FAILED', 'FAILURE', 'CANCELLED', 'REJECTED', 'EXPIRED']);

export function readCallback(body: Record<string, unknown>): CallbackFields {
  const data = isObject(body.Data) ? body.Data : isObject(body.data) ? body.data : {};
  // Data first (the gateway's own fields), then the top level (the flat shape, and the envelope's Status).
  const pick = (...names: string[]): unknown => {
    for (const source of [data, body]) {
      for (const name of names) {
        const v = source[name];
        if (v !== undefined && v !== null && v !== '') return v;
      }
    }
    return undefined;
  };
  return {
    reference: text(pick('callback_ref_no', 'paymentRefNno', 'paymentRefNo', 'payment_ref_no', 'sales_ref_no', 'salesRefNo', 'transactionId', 'transaction_id')),
    billReference: text(pick('requestRefNo', 'request_ref_no', 'requestBillNo', 'request_bill_no', 'boq_ref_no', 'order_number', 'jamiiSrvBillRef', 'JamiiSrvBillRef')),
    outcome: outcomeOf(body, data),
    amountTzs: amount(pick('amount', 'Amount')),
    merchantCode: text(pick('merchantCode', 'merchant_code')),
    transactionRef: text(pick('transactionId', 'transaction_id')),
    resultCode: text(pick('resultCode', 'result_code')),
    resultMessage: text(pick('resultMessage', 'result_message', 'result_desc', 'Message', 'message')),
    clientId: text(pick('client_id')),
    timestamp: integer(pick('timestamp')),
    checksum: text(body.checksum) ?? text(data.checksum),
  };
}

/**
 * An explicit text status wins; otherwise Error true → failed; otherwise resultCode / Status 0 →
 * success, another value → failed. A word that is neither (PENDING, PROCESSING…) is not final.
 */
function outcomeOf(body: Record<string, unknown>, data: Record<string, unknown>): Outcome {
  for (const v of [data.status, data.result_status, data.paymentStatus, data.payment_status, body.status, body.result_status, body.paymentStatus,
    body.payment_status]) {
    if (typeof v !== 'string' || v.trim() === '' || /^-?\d+$/.test(v.trim())) continue;
    const word = v.trim().toUpperCase();
    if (SUCCESS_WORDS.has(word)) return 'SUCCESS';
    if (FAILURE_WORDS.has(word)) return 'FAILED';
    return 'PENDING';
  }
  if (body.Error === true || data.Error === true) return 'FAILED';
  for (const v of [data.resultCode, data.result_code, body.result_code, body.Status, body.status]) {
    if (typeof v !== 'string' && typeof v !== 'number') continue;
    if (String(v).trim() === '') continue;
    return String(v).trim() === '0' ? 'SUCCESS' : 'FAILED';
  }
  return 'PENDING';
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function text(v: unknown): string | null {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const s = String(v).trim();
  return s === '' ? null : s.slice(0, 200);
}

/** Whole shillings: 21000, "21000" and "21000.00" are 21000; anything with a fraction, negative or huge is null. */
export function amount(v: unknown): number | null {
  const s = typeof v === 'number' ? String(v) : typeof v === 'string' ? v.trim() : '';
  if (!/^\d{1,12}(\.0+)?$/.test(s)) return null;
  return Number(s.split('.')[0]);
}

function integer(v: unknown): number | null {
  const s = typeof v === 'number' ? String(v) : typeof v === 'string' ? v.trim() : '';
  return /^\d{1,13}$/.test(s) ? Number(s) : null;
}

/** 255XXXXXXXXX from 0754…, +255754…, 255754… or 754… (PushPaymentService::normaliseMsisdn); null if not a Tanzanian mobile number. */
export function normaliseMsisdn(input: string): string | null {
  const digits = input.replace(/[\s()+-]/g, '');
  if (!/^\d+$/.test(digits)) return null;
  const local = digits.startsWith('255') ? digits.slice(3) : digits.startsWith('0') ? digits.slice(1) : digits;
  return /^[67]\d{8}$/.test(local) ? `255${local}` : null;
}

/** Last three digits only, for logs (SP-11). */
export function maskMsisdn(msisdn: string | null | undefined): string | null {
  return msisdn ? `…${msisdn.slice(-3)}` : null;
}
