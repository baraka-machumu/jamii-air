// The gateway's side and the browser's side of paying (integration §4.6; design §5.3; security doc
// SP-01…05, SP-17, SP-20). No user token. Not in the app's OpenAPI spec: the app never calls these.
//
//   POST /api/v1/payments/callback   G6. Opened and checked by the provider (allowlist, envelope,
//                                     signature, checksum, replay window), then applied once. Answers
//                                     in the ordering platform's codes so the gateway team sees the
//                                     same behaviour from both; the detail goes to our log only.
//                                     Does no outbound call, so it answers quickly (SP-20).
//   GET  /api/v1/pay/return?a=…       Where the card page sends the buyer: a page that opens the app.
//                                     It changes nothing (SP-17): the app then asks the API to check.
//   GET  /api/v1/pay/fake/:ref        The fake provider's card / QR page (fake only; 404 otherwise).
import { Controller, Get, HttpCode, Inject, Logger, NotFoundException, Param, Post, Query, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { Public } from '../../common/auth/auth.decorators.js';
import { AppConfig } from '../../config/app-config.js';
import { FakePaymentProvider } from '../../infrastructure/payments/fake-payment.provider.js';
import { CallbackRefused, PAYMENT_PROVIDER, type PaymentProvider } from '../../infrastructure/payments/payment-provider.js';
import { PaymentSettings } from '../../infrastructure/payments/payment-settings.js';
import { PaymentEngine } from './payment-engine.js';

const MINUTE = 60_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REF = /^[A-Za-z0-9_-]{1,64}$/;

@ApiExcludeController()
@Public()
@Controller()
export class PaymentCallbackController {
  private readonly logger = new Logger('Payments');

  constructor(
    private readonly engine: PaymentEngine,
    private readonly config: AppConfig,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    private readonly settings: PaymentSettings,
  ) {}

  @Post('payments/callback')
  // Its own limit per source address (SP-03). Every buyer's callback comes from the gateway's one or two
  // addresses, so it is sized for all payments together: a 429 here is a paid order nobody hears of.
  @Throttle({ default: { limit: 1200, ttl: MINUTE } })
  async callback(@Req() req: Request, @Res() res: Response): Promise<void> {
    const ip = req.ip ?? req.socket.remoteAddress ?? '';
    try {
      const opened = this.provider.openCallback(req.body, req.headers, ip);
      const r = await this.engine.applyCallback(opened, ip);
      if (r.result === 'payment_not_found') {
        res.status(404).json({ success: false, error: 'payment_not_found' });
        return;
      }
      res.status(200).json({ success: true, status: r.result === 'duplicate' ? 'duplicate' : 'processed' });
    } catch (error) {
      if (error instanceof CallbackRefused) {
        this.logger.warn({ ip, error: error.error, detail: error.detail }, 'callback refused');
        // Not an allowed address: kept for the portal's payment settings, where an admin can allow it (Schema §33).
        if (/^source .* not allowed$/.test(error.detail)) await this.settings.noteRefusedSource(ip.replace(/^::ffff:/, ''));
        res.status(error.status).json({ success: false, error: error.error });
        return;
      }
      this.logger.error({ ip, err: error }, 'callback failed');
      res.status(500).json({ success: false, error: 'internal_error' });
    }
  }

  @Get('pay/return')
  @HttpCode(200)
  payReturn(@Query('a') attemptId: string | undefined, @Res() res: Response): void {
    // Only a well-formed id goes into the link; nothing else from the query reaches the page (SP-17).
    const link = typeof attemptId === 'string' && UUID.test(attemptId) ? `jamiiair://pay/${attemptId.toLowerCase()}` : 'jamiiair://pay';
    page(res, 'Back to Kidili', `<p>Your payment is being confirmed.</p><p><a class="button" href="${link}">Back to Kidili</a></p>`,
      `<meta http-equiv="refresh" content="0;url=${link}">`);
  }

  // ── The fake provider's page (integration §8; never with the real gateway) ──

  @Get('pay/fake/:ref')
  fakePage(@Param('ref') ref: string, @Query('a') attemptId: string | undefined, @Res() res: Response): void {
    this.fake();
    if (!REF.test(ref)) throw new NotFoundException();
    const a = typeof attemptId === 'string' && UUID.test(attemptId) ? `?a=${attemptId}` : '';
    page(res, 'Test payment', `<p><strong>Test payment</strong> — no money moves. Gateway bill ${ref}.</p>
      <p><a class="button" href="${ref}/paid${a}">Pay</a> <a class="button grey" href="${ref}/failed${a}">Fail</a></p>`);
  }

  @Get('pay/fake/:ref/:result')
  async fakeResult(@Param('ref') ref: string, @Param('result') result: string, @Query('a') attemptId: string | undefined,
    @Res() res: Response): Promise<void> {
    const fake = this.fake();
    if (!REF.test(ref) || (result !== 'paid' && result !== 'failed')) throw new NotFoundException();
    const isCard = typeof attemptId === 'string' && UUID.test(attemptId);
    const bill = await fake.pageResult(ref, result === 'paid', isCard);
    if (!bill) throw new NotFoundException();
    if (isCard) {
      res.redirect(302, `${this.config.payments.returnBaseUrl}?a=${attemptId}`);
      return;
    }
    page(res, 'Test payment', `<p>${result === 'paid' ? 'Paid' : 'Failed'} (test). You can close this page.</p>`);
  }

  private fake(): FakePaymentProvider {
    if (!(this.provider instanceof FakePaymentProvider)) throw new NotFoundException();
    return this.provider;
  }
}

/** A small page with no data of the buyer's in it, and no referrer (SP-17). */
function page(res: Response, title: string, body: string, head = ''): void {
  res.status(200)
    .setHeader('Content-Type', 'text/html; charset=utf-8')
    .setHeader('Referrer-Policy', 'no-referrer')
    .setHeader('Cache-Control', 'no-store')
    .send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>${head}<style>body{font-family:system-ui,sans-serif;margin:0;padding:48px 16px;text-align:center;background:#fff;color:#111}
.button{display:inline-block;margin:8px;padding:12px 24px;border-radius:24px;background:#0a7d4f;color:#fff;text-decoration:none}
.grey{background:#666}</style></head><body><h1>Kidili</h1>${body}</body></html>`);
}
