// Pay (App Flow §16.8 step 5; design §5.1, §5.3, §7.3; SP-17; K6 P3.2), after Checkout or from an
// unpaid order's **Pay**. The screen follows the order and its payment live (src/orders/live.ts)
// and asks for the payment every 5 s as well.
//
// - *Getting your payment ready…* until the bill is issued (or **Try again** when it could not be).
// - Then **the bill**: its number, the shop, the items, delivery, the total and the time to pay by;
//   under it *Pay with* (the network and number, or card, or QR, starting from the last one used)
//   and **Pay TSh …**. Nothing is sent until the buyer taps Pay (2026-11-24: it used to start the
//   payment chosen at checkout by itself, so the buyer never saw the bill).
// - The payment started:
//   - **Push:** *Check your phone* with the number, the amount and the 3-minute countdown; **Send
//     again** (a minute after the last one), **Use another number or network**.
//   - **Card:** the gateway's page opens in the phone's browser; back in Kidili *Confirming your
//     payment*, which asks the gateway at once (and the server asks every 20 s anyway).
//   - **QR:** the code to scan with any banking or wallet app, and *Waiting for your payment*.
// - Opened again after the app was closed, it carries on with the payment still waiting (or being
//   checked by Kidili), rather than offering to pay twice.
// - In test mode (the fake provider) it says plainly that no request reaches any phone.
// - **Paid** → *Order placed* with **See my order** and **Keep shopping**. **Didn't go through** →
//   no money was taken and the cart is saved; **Try again** / **Change payment method**. A payment
//   that did not match the order is *being checked by Kidili*. A cancelled order says so.
import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, Linking, ScrollView, StyleSheet, View } from 'react-native';
import { ApiError, errorMessage } from '@/api/errors';
import {
  type ChannelCode, checkPayment, newKey, OPEN_ATTEMPT, type Order, PAID_STATES, type Payment, type PaymentChannel, PUSH_RESEND_AFTER_MS, refreshOrder, retryBill, startPayment,
  useLatestPayment, usePayment, usePaymentChannels,
} from '@/api/orders';
import { localPhone, toMsisdn } from '@/api/sellers';
import { Button } from '@/components/Button';
import { FormMessage } from '@/components/FormScreen';
import { Header } from '@/components/Header';
import { Icon } from '@/components/Icon';
import { ChannelPicker } from '@/components/orders/ChannelPicker';
import { QrCode } from '@/components/orders/QrCode';
import { Screen } from '@/components/Screen';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { formatTzs } from '@/i18n/format';
import { formatTime } from '@/i18n/time';
import { useLiveOrder } from '@/orders/live';
import { setPayIntent, usePayIntent } from '@/orders/pay';
import { useCheckoutMemory } from '@/stores/checkout';
import { useHomeSection } from '@/stores/home';
import { useTheme } from '@/theme/ThemeProvider';

/** The bill is still being got ready: ask for the order every 5 s too. */
const billPending = (order: Order | undefined) =>
  order?.status === 'AWAITING_PAYMENT' && (order.bill?.status === 'PENDING' || order.bill?.status === 'FAILED');

export default function PayScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const { space } = useTheme();
  const order = useLiveOrder(id, { pollWhile: billPending });

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={order.data ? t('pay.titleOrder', { number: order.data.number }) : t('pay.title')} />
      {order.data ? <Pay order={order.data} /> : order.isError ? (
        <View style={[styles.center, { gap: space.sm }]}>
          <Text muted style={styles.textCenter}>{errorMessage(order.error, t)}</Text>
          <Button kind="secondary" label={t('common.retry')} onPress={() => void order.refetch()} />
        </View>
      ) : <Spinner style={styles.center} />}
    </Screen>
  );
}

function Pay({ order }: { order: Order }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { space } = useTheme();
  const intent = usePayIntent((s) => s.byOrder[order.id]) ?? {};
  const channels = usePaymentChannels();
  const payment = usePayment(intent.attemptId);
  // Nothing started on this screen yet: is a payment for this order still on its way?
  const unpaid = order.status === 'AWAITING_PAYMENT';
  const latest = useLatestPayment(order.id, unpaid && !intent.attemptId);
  const resume = !intent.attemptId && latest.data && (OPEN_ATTEMPT.has(latest.data.status) || latest.data.status === 'HELD') ? latest.data : null;
  useEffect(() => {
    if (resume) setPayIntent(order.id, { attemptId: resume.id, channel: resume.channel, msisdn: resume.msisdn ?? undefined });
  }, [resume, order.id]);
  const lastChannel = useCheckoutMemory((m) => m.channel);
  const remember = useCheckoutMemory((m) => m.remember);
  const [changing, setChanging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const billReady = order.bill?.status === 'ISSUED';
  const list = channels.data?.channels ?? [];

  const start = async (channel: ChannelCode, msisdn: string | undefined) => {
    setBusy(true);
    setError(undefined);
    try {
      const p = await startPayment(queryClient, order.id, channel, msisdn, newKey('pay'));
      setPayIntent(order.id, { channel, msisdn, attemptId: p.id, redirectUrl: p.redirectUrl });
      remember({ channel });
      setChanging(false);
      if (p.redirectUrl) void Linking.openURL(p.redirectUrl).catch(() => undefined);
    } catch (e) {
      if (e instanceof ApiError && (e.code === 'ALREADY_PAID' || e.code === 'PAYMENT_NOT_READY' || e.code === 'ORDER_NOT_AWAITING_PAYMENT')) {
        refreshOrder(queryClient, order.id);
      }
      setError(errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  };

  const p = payment.data;
  if (PAID_STATES.has(order.status) || p?.status === 'SUCCEEDED') return <Paid order={order} />;
  if (order.status !== 'AWAITING_PAYMENT') return <Closed order={order} />;

  if (!billReady) return <GettingReady order={order} />;
  if ((!channels.data && channels.isPending) || (!intent.attemptId && latest.isPending && latest.fetchStatus !== 'idle') || resume
    || (intent.attemptId && payment.isPending)) return <Spinner style={styles.center} />;

  const card = channels.data?.channels.find((c) => c.code === (p?.channel ?? intent.channel));
  return (
    <ScrollView contentContainerStyle={{ gap: space.md, paddingBottom: space.lg }} keyboardShouldPersistTaps="handled">
      {channels.data?.testMode ? <FormMessage tone="info" text={t('pay.testMode')} /> : null}
      {p && !changing ? (
        <Attempt order={order} payment={p} kind={card?.kind ?? 'PUSH'} channelName={card?.name ?? p.channel} redirectUrl={intent.redirectUrl ?? null}
          testMode={!!channels.data?.testMode} busy={busy} onAgain={() => void start(p.channel, p.msisdn ?? undefined)} onChange={() => setChanging(true)} />
      ) : busy && !changing ? (
        <View style={[styles.center, { gap: space.sm }]}>
          <Spinner />
          <Text muted>{t('pay.starting')}</Text>
        </View>
      ) : (
        <>
          <BillCard order={order} />
          <Choose order={order} channels={list} initial={{ channel: intent.channel ?? (lastChannel as ChannelCode | null) ?? undefined, msisdn: intent.msisdn }}
            busy={busy} onPay={(channel, msisdn) => void start(channel, msisdn)} onBack={p ? () => setChanging(false) : undefined} />
        </>
      )}
      <FormMessage text={error} />
    </ScrollView>
  );
}

/** Choose how to pay (no payment yet, or Change payment method). */
function Choose({ order, channels, initial, busy, onPay, onBack }: {
  order: Order;
  channels: PaymentChannel[];
  initial: { channel?: ChannelCode; msisdn?: string };
  busy: boolean;
  onPay: (channel: ChannelCode, msisdn: string | undefined) => void;
  onBack?: () => void;
}) {
  const { t } = useTranslation();
  const { space } = useTheme();
  const [channel, setChannel] = useState<ChannelCode | null>(
    () => channels.find((c) => c.code === initial.channel)?.code ?? channels[0]?.code ?? null);
  const [number, setNumber] = useState(initial.msisdn ? localPhone(initial.msisdn) : order.phone ? localPhone(order.phone) : '');
  const [tried, setTried] = useState(false);
  const chosen = channels.find((c) => c.code === channel);
  const msisdn = toMsisdn(number);
  const numberError = chosen?.kind === 'PUSH' && !msisdn ? t('sellers.phoneError') : undefined;
  const pay = () => {
    setTried(true);
    if (!chosen || numberError) return;
    onPay(chosen.code, chosen.kind === 'PUSH' ? msisdn! : undefined);
  };
  return (
    <View style={{ gap: space.md }}>
      <Text variant="title" accessibilityRole="header">{t('pay.payWith')}</Text>
      {channels.length === 0 ? <Text muted>{t('pay.noChannels')}</Text> : (
        <ChannelPicker channels={channels} value={channel} onChange={setChannel} msisdn={number} onMsisdn={setNumber}
          msisdnError={tried ? numberError : undefined} />
      )}
      <Button label={t('checkout.pay', { total: formatTzs(order.totalTzs) })} onPress={pay} loading={busy} disabled={!chosen}
        testID="pay-start" />
      {onBack ? <Button kind="tertiary" label={t('common.back')} onPress={onBack} /> : null}
    </View>
  );
}

/** The bill the gateway issued for this order: what is being paid, before anything is sent. */
function BillCard({ order }: { order: Order }) {
  const { t, i18n } = useTranslation();
  const { colors, space, radius } = useTheme();
  const bill = order.bill!;
  return (
    <View style={[styles.bill, { gap: space.xs, backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.md }]}
      testID="pay-bill">
      <Text variant="title" accessibilityRole="header">{t('pay.billTitle')}</Text>
      <Line label={t('pay.billNumber')} value={bill.reference} strong testID="pay-bill-number" />
      {order.shop ? <Line label={t('pay.billShop')} value={order.shop.shopName} /> : null}
      <View style={[styles.rule, { backgroundColor: colors.border, marginVertical: space.xs }]} />
      {order.items.map((item, i) => (
        <Line key={`${item.optionId ?? item.name}-${i}`} value={formatTzs(item.priceTzs * item.quantity)}
          label={`${item.name}${item.optionLabel ? ` · ${item.optionLabel}` : ''} × ${item.quantity}`} />
      ))}
      <Line label={order.fulfilment === 'PICKUP' ? t('checkout.pickup') : t('cart.delivery')}
        value={order.fulfilment === 'PICKUP' ? '' : order.deliveryTzs > 0 ? formatTzs(order.deliveryTzs) : t('cart.free')} />
      <View style={[styles.rule, { backgroundColor: colors.border, marginVertical: space.xs }]} />
      <Line label={t('cart.total')} value={formatTzs(bill.amountTzs)} strong testID="pay-bill-total" />
      {order.paymentDueAt ? (
        <Text variant="caption" muted>{t('pay.billDue', { time: formatTime(order.paymentDueAt, i18n.language) })}</Text>
      ) : null}
    </View>
  );
}

function Line({ label, value, strong, testID }: { label: string; value: string; strong?: boolean; testID?: string }) {
  const variant = strong ? 'bodyStrong' : 'body';
  return (
    <View style={styles.line}>
      <Text variant={variant} style={styles.fill}>{label}</Text>
      <Text variant={variant} selectable testID={testID}>{value}</Text>
    </View>
  );
}

/** Whole seconds until `iso`, ticking every second. */
function useSecondsLeft(iso: string | null | undefined): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [iso]);
  return iso ? Math.max(0, Math.ceil((Date.parse(iso) - now) / 1000)) : null;
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function Attempt({ order, payment, kind, channelName, redirectUrl, testMode, busy, onAgain, onChange }: {
  order: Order;
  payment: Payment;
  kind: string;
  channelName: string;
  redirectUrl: string | null;
  /** The fake provider: nothing is sent to any phone. */
  testMode: boolean;
  busy: boolean;
  onAgain: () => void;
  onChange: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { colors, space } = useTheme();
  const open = OPEN_ATTEMPT.has(payment.status);
  const left = useSecondsLeft(open && kind === 'PUSH' ? payment.expiresAt : null);
  const sinceSent = useSecondsLeft(open && kind === 'PUSH' && payment.sentAt
    ? new Date(Date.parse(payment.sentAt) + PUSH_RESEND_AFTER_MS).toISOString() : null);
  const [checking, setChecking] = useState(false);
  const [back, setBack] = useState(false);

  const check = async () => {
    setChecking(true);
    try {
      await checkPayment(queryClient, payment.id);
    } catch {
      // The poll and the server's own checks carry on.
    } finally {
      setChecking(false);
    }
  };

  // Back from the card page (the phone's browser): ask the gateway straight away.
  useEffect(() => {
    if (kind !== 'CARD' || !open) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      setBack(true);
      void check();
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-subscribed per attempt
  }, [kind, open, payment.id]);

  if (payment.status === 'HELD') {
    return (
      <Result icon="lock" title={t('pay.heldTitle')} body={t('pay.heldBody')} tone={colors.textMuted} />
    );
  }

  if (!open) {
    const expired = payment.status === 'EXPIRED';
    return (
      <View style={{ gap: space.md }}>
        <Result icon="close" tone={colors.danger} title={expired ? t('pay.expiredTitle') : t('pay.failedTitle')} body={t(expired ? 'pay.expiredBody' : 'pay.failedBody')}
          detail={expired ? undefined : payment.message ?? undefined} />
        {expired ? <Button kind="soft" label={t('pay.checkNow')} onPress={() => void check()} loading={checking} testID="pay-check" /> : null}
        <Button label={t('pay.tryAgain')} onPress={onAgain} loading={busy} testID="pay-again" />
        <Button kind="secondary" label={t('pay.change')} onPress={onChange} disabled={busy} testID="pay-change" />
      </View>
    );
  }

  if (kind === 'CARD') {
    return (
      <View style={{ gap: space.md }}>
        <Result icon="tag" tone={colors.primary} title={redirectUrl && !back ? t('pay.cardOpening') : t('pay.cardConfirming')}
          body={t('pay.cardBody', { amount: formatTzs(payment.amountTzs) })} waiting />
        {redirectUrl ? (
          <Button kind="secondary" label={t('pay.cardOpenAgain')} onPress={() => void Linking.openURL(redirectUrl).catch(() => undefined)}
            testID="pay-card-open" />
        ) : null}
        <Button kind="soft" label={t('pay.checkNow')} onPress={() => void check()} loading={checking} testID="pay-check" />
        <Button kind="tertiary" label={t('pay.change')} onPress={onChange} />
      </View>
    );
  }

  if (kind === 'QR') {
    const qr = payment.qrPayload ?? order.bill?.qrPayload;
    return (
      <View style={{ gap: space.md, alignItems: 'center' }}>
        <Text variant="title" accessibilityRole="header" style={styles.textCenter}>{t('pay.qrTitle')}</Text>
        <Text muted style={styles.textCenter}>{t('pay.qrBody', { amount: formatTzs(payment.amountTzs) })}</Text>
        {qr ? <QrCode value={qr} size={240} label={t('pay.qrLabel', { number: order.number })} /> : <Text muted>{t('pay.qrMissing')}</Text>}
        <View style={styles.waiting}>
          <Spinner />
          <Text muted accessibilityLiveRegion="polite">{t('pay.qrWaiting')}</Text>
        </View>
        <Button kind="tertiary" label={t('pay.change')} onPress={onChange} />
      </View>
    );
  }

  // Push: Check your phone.
  const confirming = payment.status === 'PENDING_CONFIRMATION';
  return (
    <View style={{ gap: space.md }}>
      <Result icon="phone" tone={colors.primary} waiting
        title={confirming ? t('pay.pushConfirming') : testMode ? t('pay.pushTestTitle') : t('pay.pushTitle')}
        body={t(testMode ? 'pay.pushTestBody' : 'pay.pushBody', { network: channelName, phone: payment.msisdn ? localPhone(payment.msisdn) : '', amount: formatTzs(payment.amountTzs) })}
        detail={left !== null && !confirming ? (left > 0 ? t('pay.pushLeft', { time: clock(left) }) : t('pay.pushNoAnswer')) : undefined} />
      <Button kind="soft" label={t('pay.checkNow')} onPress={() => void check()} loading={checking} testID="pay-check" />
      <Button kind="secondary" label={sinceSent ? t('pay.sendAgainIn', { count: sinceSent }) : t('pay.sendAgain')} onPress={onAgain}
        loading={busy} disabled={!!sinceSent} testID="pay-again" />
      <Button kind="tertiary" label={t('pay.otherNumber')} onPress={onChange} testID="pay-change" />
    </View>
  );
}

function Result({ icon, tone, title, body, detail, waiting }: {
  icon: 'phone' | 'tag' | 'close' | 'lock' | 'check';
  tone: string;
  title: string;
  body: string;
  detail?: string;
  waiting?: boolean;
}) {
  const { colors, space, radius } = useTheme();
  return (
    <View style={[styles.result, { gap: space.sm, paddingVertical: space.lg }]} accessibilityLiveRegion="polite">
      <View style={[styles.badge, { backgroundColor: colors.surfaceMuted, borderRadius: radius.full }]}>
        <Icon name={icon} size={30} color={tone} />
      </View>
      <Text variant="heading" accessibilityRole="header" style={styles.textCenter} testID="pay-title">{title}</Text>
      <Text style={styles.textCenter}>{body}</Text>
      {detail ? <Text variant="bodyStrong" muted style={styles.textCenter} testID="pay-detail">{detail}</Text> : null}
      {waiting ? <Spinner /> : null}
    </View>
  );
}

function GettingReady({ order }: { order: Order }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { colors, space } = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const failed = order.bill?.status === 'FAILED';
  const retry = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await retryBill(queryClient, order.id);
    } catch (e) {
      setError(errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: space.md }}>
      <Result icon={failed ? 'close' : 'tag'} tone={failed ? colors.danger : colors.primary} waiting={!failed}
        title={failed ? t('pay.billFailedTitle') : t('pay.gettingReady')} body={failed ? t('pay.billFailedBody') : t('pay.gettingReadyBody')} />
      {failed ? <Button label={t('pay.tryAgain')} onPress={() => void retry()} loading={busy} testID="pay-bill-retry" /> : null}
      <FormMessage text={error} />
    </View>
  );
}

function Paid({ order }: { order: Order }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, space } = useTheme();
  const count = order.items.reduce((n, i) => n + i.quantity, 0);
  return (
    <View style={{ gap: space.md }}>
      <Result icon="check" tone={colors.success} title={t('pay.paidTitle')}
        body={t('pay.paidBody', { number: order.number, count, total: formatTzs(order.totalTzs) })} />
      <Button label={t('pay.seeOrder')} onPress={() => router.replace({ pathname: '/order/[id]', params: { id: order.id } })} testID="pay-see-order" />
      <Button kind="secondary" label={t('pay.keepShopping')} onPress={() => { useHomeSection.setState({ section: 'shops' }); router.dismissTo('/'); }} />
    </View>
  );
}

function Closed({ order }: { order: Order }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, space } = useTheme();
  const timedOut = order.status === 'CANCELLED' && order.cancelledBy === 'SYSTEM';
  return (
    <View style={{ gap: space.md }}>
      <Result icon="close" tone={colors.danger} title={t(`orders.status.${order.status}`)}
        body={timedOut ? t('pay.timedOutBody') : order.status === 'CANCELLED' ? t('pay.cancelledBody') : t('pay.closedBody')} />
      <Button label={t('pay.seeOrder')} onPress={() => router.replace({ pathname: '/order/[id]', params: { id: order.id } })} />
      {order.status === 'CANCELLED' ? <Button kind="secondary" label={t('cart.title')} onPress={() => router.replace('/cart')} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  bill: { borderWidth: 1, padding: 14 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  rule: { height: StyleSheet.hairlineWidth },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  textCenter: { textAlign: 'center' },
  result: { alignItems: 'center' },
  badge: { width: 64, height: 64, alignItems: 'center', justifyContent: 'center' },
  waiting: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
