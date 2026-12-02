// What each person can do on an order (design §6.1, §9, §10; App Flow §16.8 step 6, §16.9 steps 3
// and 6). The API decides who may do what (and refuses otherwise); these show the buttons that fit
// the order's state.
//
// - Buyer: **Pay** and **Cancel** while unpaid; the **handover code** in large digits until it is
//   handed over; **I received it** once delivered; **Report a problem** until completed; what a
//   cancelled, refunded or double-paid order means for them.
// - Seller: **Ready for pick-up** and **Enter the buyer's code** (pick-up); **Assign delivery** (an
//   agent, or the seller) and **Mark as sent** (delivery); **Cancel order** with a reason (a refund
//   is then owed); **Unlock handover** after five wrong codes; the refund notices.
// - Agent (or the seller delivering it): **I've collected it** → **Start trip** → **Enter the
//   buyer's code**, or **Couldn't deliver** with a reason. Sharing the location on the way comes
//   with the next native build (tracker P5).
import { useQueryClient } from '@tanstack/react-query';
import { type Href, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Alert, StyleSheet, View } from 'react-native';
import { deliveryCollected, deliveryFailed, deliveryHandover, deliveryStart, MAX_FAIL_REASON, useShopAgents } from '@/api/deliveries';
import { errorMessage } from '@/api/errors';
import {
  assignDelivery, cancelOrder, confirmReceived, markReady, markSent, MAX_PROBLEM, MAX_REASON, type Order, raiseProblem, sellerCancel,
  unlockHandover, useHandoverCode,
} from '@/api/orders';
import { formatTzs } from '@/i18n/format';
import { formatTime } from '@/i18n/time';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '../Button';
import { openPrompt } from '../PromptSheet';
import { type SheetAction, showActions } from '../Sheet';
import { Text } from '../Text';
import { showToast } from '../Toast';
import { confirm, Notice, useAction } from './parts';

const OPEN_FOR_PROBLEM: ReadonlySet<string> = new Set(['PAID', 'SENT', 'READY_FOR_PICKUP', 'DELIVERED']);

// ── Buyer ──

export function BuyerPanel({ order }: { order: Order }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { space } = useTheme();
  const { busy, run } = useAction();
  const refund = formatTzs(order.totalTzs);

  const problem = () => openPrompt({
    title: t('orders.problemTitle'), body: t('orders.problemBody'), label: t('orders.problemLabel'), submit: t('orders.problemSend'),
    minLength: 3, maxLength: MAX_PROBLEM, multiline: true, testID: 'order-problem',
    onSubmit: async (details) => {
      try {
        await raiseProblem(queryClient, order.id, details);
        return undefined;
      } catch (e) {
        return errorMessage(e, t);
      }
    },
  });

  return (
    <View style={{ gap: space.sm }}>
      {order.status === 'AWAITING_PAYMENT' ? (
        <>
          <Notice title={t('orders.unpaidTitle')}
            body={order.paymentDueAt ? t('orders.unpaidBody', { time: formatTime(order.paymentDueAt, i18n.language) }) : undefined} />
          <Button label={t('checkout.pay', { total: formatTzs(order.totalTzs) })} testID="order-pay"
            onPress={() => router.push({ pathname: '/order/[id]/pay', params: { id: order.id } })} />
          <Button kind="secondary" label={t('orders.cancel')} loading={busy === 'cancel'} testID="order-cancel"
            onPress={() => confirm(t('orders.cancelTitle'), t('orders.cancelBody'), t('orders.cancel'), t('common.back'),
              () => void run('cancel', () => cancelOrder(queryClient, order.id), t('orders.cancelled')), true)} />
        </>
      ) : null}

      {order.status === 'READY_FOR_PICKUP' ? <Notice tone="success" title={t('orders.readyTitle', { shop: order.shop?.shopName ?? '' })} /> : null}
      {order.handoverAvailable ? <HandoverCodeCard order={order} /> : null}

      {order.status === 'CANCELLED' && order.cancelledBy === 'SELLER' ? (
        <Notice tone="danger" title={t('orders.sellerCancelledTitle')}
          body={[order.flags.includes('REFUND_OWED') ? t('orders.owedToYou', { amount: refund }) : null,
            order.cancelReason ? t('orders.reason', { reason: order.cancelReason }) : null].filter(Boolean).join(' ')} />
      ) : order.status === 'CANCELLED' ? (
        <Notice title={order.cancelledBy === 'SYSTEM' ? t('orders.timedOutTitle') : t('orders.cancelledTitle')}
          body={order.flags.includes('REFUND_OWED') ? t('orders.owedToYou', { amount: refund }) : t('orders.cancelledBody')} />
      ) : order.flags.includes('REFUND_OWED') ? <Notice tone="danger" title={t('orders.flag.REFUND_OWED')} body={t('orders.owedToYou', { amount: refund })} /> : null}
      {order.flags.includes('DOUBLE_PAID') ? <Notice tone="danger" title={t('orders.flag.DOUBLE_PAID')} body={t('orders.doublePaidBuyer')} /> : null}
      {order.status === 'PROBLEM_RAISED' ? <Notice tone="danger" title={t('orders.problemRaisedTitle')} body={order.problemDetails ?? undefined} /> : null}
      {order.status === 'REFUNDED' ? <Notice tone="success" title={t('orders.refundedTitle')} body={t('orders.refundedBody')} /> : null}

      {order.status === 'DELIVERED' ? (
        <Button label={t('orders.received')} loading={busy === 'received'} testID="order-received"
          onPress={() => confirm(t('orders.receivedTitle'), t('orders.receivedBody'), t('orders.received'), t('common.cancel'),
            () => void run('received', () => confirmReceived(queryClient, order.id), t('orders.thanks')))} />
      ) : null}
      {OPEN_FOR_PROBLEM.has(order.status) ? (
        <Button kind="tertiary" label={t('orders.problem')} onPress={problem} testID="order-problem" />
      ) : null}
    </View>
  );
}

function HandoverCodeCard({ order }: { order: Order }) {
  const { t } = useTranslation();
  const { colors, space, radius } = useTheme();
  const code = useHandoverCode(order.id, true);
  if (!code.data) return null;
  if (code.data.locked) return <Notice tone="danger" title={t('orders.handoverLockedTitle')} body={t('orders.handoverLockedBuyer')} />;
  if (!code.data.code) return null;
  return (
    <View style={[styles.code, { backgroundColor: colors.primarySoft, borderRadius: radius.md, gap: space.xs }]} testID="order-handover"
      accessible accessibilityLabel={`${t('orders.handoverTitle')}: ${code.data.code.split('').join(' ')}. ${t(order.fulfilment === 'PICKUP' ? 'orders.handoverBodyPickup' : 'orders.handoverBody')}`}>
      <Text variant="caption" muted>{t('orders.handoverTitle')}</Text>
      <Text variant="display" style={styles.digits} color={colors.primary}>{code.data.code}</Text>
      <Text style={styles.center}>{t(order.fulfilment === 'PICKUP' ? 'orders.handoverBodyPickup' : 'orders.handoverBody')}</Text>
    </View>
  );
}

// ── Seller ──

export function SellerPanel({ order }: { order: Order }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { space } = useTheme();
  const { busy, run } = useAction();
  const agents = useShopAgents();
  const d = order.delivery;
  const pickup = order.fulfilment === 'PICKUP';
  const failed = d?.status === 'FAILED';
  const canAssign = !pickup && (order.status === 'PAID' || (order.status === 'SENT' && failed))
    && (!d || ['UNASSIGNED', 'ASSIGNED', 'FAILED'].includes(d.status));
  const canCancel = order.status === 'PAID' || order.status === 'READY_FOR_PICKUP' || (order.status === 'SENT' && failed);
  const owed = formatTzs(order.totalTzs);

  const assign = async () => {
    // On a slow connection the list may not be here yet: wait for it rather than offer only yourself.
    const all = agents.data ?? (await agents.refetch()).data ?? [];
    const active = all.filter((a) => a.status === 'ACTIVE');
    const actions: SheetAction[] = [
      ...active.map((a) => ({
        label: a.displayName ? `${a.displayName} (@${a.username})` : `@${a.username}`,
        onPress: () => void run('assign', () => assignDelivery(queryClient, order.id, a.userId), t('orders.assigned', { name: a.username })),
      })),
      { label: t('orders.deliverMyself'), onPress: () => void run('assign', () => assignDelivery(queryClient, order.id, null), t('orders.assignedSelf')) },
      { label: active.length ? t('orders.manageAgents') : t('orders.addAgents'), onPress: () => router.push('/shop-agents' as Href) },
    ];
    showActions(actions, { title: t('orders.assignTitle'), cancel: t('common.cancel') });
  };

  const cancel = () => openPrompt({
    title: t('orders.sellerCancelTitle'), body: t('orders.sellerCancelBody', { amount: owed }), label: t('orders.sellerCancelLabel'),
    submit: t('orders.cancel'), destructive: true, minLength: 3, maxLength: MAX_REASON, multiline: true, testID: 'order-seller-cancel',
    onSubmit: async (reason) => {
      try {
        await sellerCancel(queryClient, order.id, reason);
        return undefined;
      } catch (e) {
        return errorMessage(e, t);
      }
    },
  });

  return (
    <View style={{ gap: space.sm }}>
      {order.status === 'AWAITING_PAYMENT' ? (
        <Notice title={t('orders.sellerUnpaidTitle')} testID="order-seller-unpaid"
          body={order.paymentDueAt ? t('orders.sellerUnpaidBody', { time: formatTime(order.paymentDueAt, i18n.language) }) : undefined} />
      ) : null}
      {order.flags.includes('REFUND_OWED') ? <Notice tone="danger" title={t('orders.flag.REFUND_OWED')} body={t('orders.owedBySeller', { amount: owed })} testID="order-refund-owed" /> : null}
      {order.flags.includes('DOUBLE_PAID') ? <Notice tone="danger" title={t('orders.flag.DOUBLE_PAID')} body={t('orders.doublePaidSeller')} /> : null}
      {order.status === 'PROBLEM_RAISED' ? <Notice tone="danger" title={t('orders.problemRaisedSeller')} body={order.problemDetails ?? undefined} /> : null}
      {order.status === 'CANCELLED' && order.cancelReason ? <Notice title={t('orders.cancelledTitle')} body={t('orders.reason', { reason: order.cancelReason })} /> : null}
      {failed && d?.failReason ? <Notice tone="danger" title={t('orders.delivery.FAILED')} body={d.failReason} /> : null}

      {order.flags.includes('HANDOVER_LOCKED') ? (
        <>
          <Notice tone="danger" title={t('orders.handoverLockedTitle')} body={t('orders.handoverLockedSeller')} />
          <Button kind="secondary" label={t('orders.unlock')} loading={busy === 'unlock'} testID="order-unlock"
            onPress={() => void run('unlock', () => unlockHandover(queryClient, order.id), t('orders.unlocked'))} />
        </>
      ) : null}

      {pickup && order.status === 'PAID' ? (
        <Button label={t('orders.ready')} loading={busy === 'ready'} testID="order-ready"
          onPress={() => void run('ready', () => markReady(queryClient, order.id), t('orders.readyDone'))} />
      ) : null}
      {pickup && (order.status === 'PAID' || order.status === 'READY_FOR_PICKUP') && !order.flags.includes('HANDOVER_LOCKED') ? (
        <Button kind={order.status === 'READY_FOR_PICKUP' ? 'primary' : 'secondary'} label={t('orders.enterCode')} testID="order-enter-code"
          onPress={() => enterCode(order, t, (code) => deliveryHandover(queryClient, order.id, code))} />
      ) : null}

      {canAssign ? (
        <>
          {d?.agent && d.status === 'ASSIGNED' && !d.agentIsSeller ? (
            <Text muted>{t('orders.assignedTo', { name: d.agent.displayName || `@${d.agent.username}` })}</Text>
          ) : null}
          <Button kind={d?.status === 'ASSIGNED' ? 'secondary' : 'primary'} label={d?.status === 'ASSIGNED' ? t('orders.reassign') : t('orders.assign')}
            loading={busy === 'assign'} onPress={() => void assign()} testID="order-assign" />
          {order.status === 'PAID' ? (
            <Button kind="secondary" label={t('orders.markSent')} loading={busy === 'sent'} testID="order-mark-sent"
              onPress={() => confirm(t('orders.markSentTitle'), t('orders.markSentBody'), t('orders.markSent'), t('common.cancel'),
                () => void run('sent', () => markSent(queryClient, order.id), t('orders.markedSent')))} />
          ) : null}
        </>
      ) : null}

      {d?.agentIsSeller ? <DeliveryActions order={order} /> : null}

      {canCancel ? <Button kind="tertiary" label={t('orders.sellerCancel')} onPress={cancel} testID="order-seller-cancel" /> : null}
    </View>
  );
}

// ── Delivering (an agent, or the seller who delivers it) ──

/** Asks for the buyer's 4 digits; a wrong code says how many tries are left. */
function enterCode(order: Order, t: ReturnType<typeof useTranslation>['t'],
  send: (code: string) => Promise<{ result: string; triesLeft: number | null }>): void {
  openPrompt({
    title: t('orders.enterCodeTitle'), body: t(order.fulfilment === 'PICKUP' ? 'orders.enterCodeBodyPickup' : 'orders.enterCodeBody'),
    label: t('orders.codeLabel'), submit: t('orders.codeSubmit'), minLength: 4, maxLength: 4, keyboardType: 'number-pad',
    filter: (v) => v.replace(/\D/g, ''), testID: 'order-code',
    onSubmit: async (code) => {
      try {
        const r = await send(code);
        if (r.result === 'DELIVERED') {
          showToast(t('orders.deliveredDone'));
          return undefined;
        }
        if (r.result === 'LOCKED') {
          Alert.alert(t('orders.handoverLockedTitle'), t('orders.codeLocked'));
          return undefined;
        }
        return t('orders.codeWrong', { count: r.triesLeft ?? 0 });
      } catch (e) {
        return errorMessage(e, t);
      }
    },
  });
}

export function DeliveryActions({ order }: { order: Order }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { space } = useTheme();
  const { busy, run } = useAction();
  const status = order.delivery?.status;
  const onTheWay = status === 'COLLECTED' || status === 'ON_THE_WAY';
  const locked = order.flags.includes('HANDOVER_LOCKED');

  const failed = () => openPrompt({
    title: t('orders.failedTitle'), body: t('orders.failedBody'), label: t('orders.failedLabel'), placeholder: t('orders.failedPlaceholder'),
    submit: t('orders.failedSend'), destructive: true, minLength: 3, maxLength: MAX_FAIL_REASON, multiline: true, testID: 'order-failed',
    onSubmit: async (reason) => {
      try {
        await deliveryFailed(queryClient, order.id, reason);
        return undefined;
      } catch (e) {
        return errorMessage(e, t);
      }
    },
  });

  return (
    <View style={{ gap: space.sm }}>
      {status === 'ASSIGNED' ? (
        <Button label={t('orders.collected')} loading={busy === 'collected'} testID="delivery-collected"
          onPress={() => void run('collected', () => deliveryCollected(queryClient, order.id), t('orders.collectedDone'))} />
      ) : null}
      {status === 'COLLECTED' ? (
        <Button kind="secondary" label={t('orders.startTrip')} loading={busy === 'start'} testID="delivery-start"
          onPress={() => void run('start', () => deliveryStart(queryClient, order.id), t('orders.startTripDone'))} />
      ) : null}
      {onTheWay && locked ? <Notice tone="danger" title={t('orders.handoverLockedTitle')} body={t('orders.handoverLockedAgent')} /> : null}
      {onTheWay && !locked ? (
        <Button label={t('orders.enterCode')} testID="delivery-code"
          onPress={() => enterCode(order, t, (code) => deliveryHandover(queryClient, order.id, code))} />
      ) : null}
      {onTheWay ? <Button kind="tertiary" label={t('orders.failed')} onPress={failed} testID="delivery-failed" /> : null}
      {status === 'DELIVERED' ? <Notice tone="success" title={t('orders.delivery.DELIVERED')} /> : null}
      {status === 'FAILED' && order.myRole === 'AGENT' ? <Notice tone="danger" title={t('orders.delivery.FAILED')} body={order.delivery?.failReason ?? undefined} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  code: { alignItems: 'center', padding: 16 },
  digits: { fontSize: 44, lineHeight: 52, letterSpacing: 12 },
  center: { textAlign: 'center' },
});
