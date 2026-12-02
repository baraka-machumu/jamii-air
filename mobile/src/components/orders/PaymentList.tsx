// Payment history (App Flow §16.13): the rows of Payments (the buyer's) and Payments received (the
// seller's), and the details of one, in a sheet: the state, amount, method and number, the order, the
// bill number, the gateway's receipt to quote when something is wrong, and the times; from it the order,
// or carrying on with an unpaid one. The list is live (src/orders/live.ts); pull to refresh.
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/errors';
import { OPEN_ATTEMPT, type PaymentCard, usePayments } from '@/api/orders';
import { localPhone } from '@/api/sellers';
import { formatTzs } from '@/i18n/format';
import { formatDay, formatTime } from '@/i18n/time';
import { useTheme } from '@/theme/ThemeProvider';
import { type Palette, radius as radii } from '@/theme/tokens';
import { Button } from '../Button';
import { EmptyState } from '../EmptyState';
import { Icon, type IconName } from '../Icon';
import { closeSheet, openSheet } from '../Sheet';
import { Spinner } from '../Spinner';
import { Text } from '../Text';

const KIND_ICON: Record<string, IconName> = { PUSH: 'phone', CARD: 'tag', QR: 'image' };

export function paymentColor(status: string, colors: Palette): string {
  if (status === 'SUCCEEDED') return colors.success;
  if (status === 'FAILED' || status === 'EXPIRED') return colors.danger;
  return OPEN_ATTEMPT.has(status) || status === 'HELD' ? colors.primary : colors.textMuted;
}

export function PaymentList({ role, status, orderId, empty }: {
  role: 'buyer' | 'seller';
  status?: string | null;
  orderId?: string;
  empty: { title: string; body?: string };
}) {
  const { t } = useTranslation();
  const { colors, space } = useTheme();
  const payments = usePayments(role, { status, orderId });
  const items = payments.data?.pages.flatMap((p) => p.items) ?? [];

  if (payments.isPending) return <Spinner style={styles.center} />;
  if (payments.isError && items.length === 0) {
    return (
      <View style={[styles.center, { gap: space.sm }]}>
        <Text muted style={styles.textCenter}>{errorMessage(payments.error, t)}</Text>
        <Button kind="secondary" label={t('common.retry')} onPress={() => void payments.refetch()} />
      </View>
    );
  }
  return (
    <FlatList
      data={items}
      keyExtractor={(p) => p.id}
      contentContainerStyle={{ gap: space.xs, paddingBottom: space.lg, flexGrow: 1 }}
      renderItem={({ item }) => <PaymentRow payment={item} role={role} />}
      ListEmptyComponent={<EmptyState doodle="shop" title={empty.title} body={empty.body} />}
      onEndReached={() => { if (payments.hasNextPage && !payments.isFetchingNextPage) void payments.fetchNextPage(); }}
      onEndReachedThreshold={0.5}
      ListFooterComponent={payments.isFetchingNextPage ? <ActivityIndicator style={{ margin: space.md }} color={colors.textMuted} /> : null}
      refreshControl={<RefreshControl refreshing={payments.isRefetching && !payments.isFetchingNextPage} onRefresh={() => void payments.refetch()}
        tintColor={colors.textMuted} />}
    />
  );
}

const whoOf = (p: PaymentCard, role: 'buyer' | 'seller') => (role === 'seller' ? (p.buyer ? p.buyer.displayName || `@${p.buyer.username}` : '') : p.shop?.shopName ?? '');

function PaymentRow({ payment, role }: { payment: PaymentCard; role: 'buyer' | 'seller' }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const who = whoOf(payment, role);
  const status = t(`payments.status.${payment.status}`);
  const flags = payment.status === 'SUCCEEDED' ? payment.flags.filter((f) => f !== 'HANDOVER_LOCKED').map((f) => t(`orders.flag.${f}`)) : [];
  const amount = formatTzs(payment.amountTzs);
  return (
    <Pressable onPress={() => openSheet(<PaymentDetails payment={payment} role={role} />)} accessibilityRole="button" testID={`payment-${payment.id}`}
      accessibilityLabel={[amount, status, payment.channelName, t('orders.number', { number: payment.orderNumber }), who, ...flags].filter(Boolean).join(', ')}
      style={({ pressed }) => [styles.row, { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.8 : 1 }]}>
      <View style={[styles.tile, { backgroundColor: colors.surfaceMuted }]}>
        <Icon name={KIND_ICON[payment.kind] ?? 'receipt'} size={20} color={paymentColor(payment.status, colors)} />
      </View>
      <View style={styles.fill}>
        <View style={styles.top}>
          <Text variant="bodyStrong" numberOfLines={1} style={styles.fill}>{amount}</Text>
          <Text variant="caption" muted>{formatDay(payment.createdAt, i18n.language)} · {formatTime(payment.createdAt, i18n.language)}</Text>
        </View>
        <Text variant="caption" numberOfLines={1}>{payment.channelName} · {t('orders.number', { number: payment.orderNumber })}{who ? ` · ${who}` : ''}</Text>
        <Text variant="caption" color={paymentColor(payment.status, colors)} numberOfLines={1}>{[status, ...flags].join(' · ')}</Text>
      </View>
    </Pressable>
  );
}

function PaymentDetails({ payment: p, role }: { payment: PaymentCard; role: 'buyer' | 'seller' }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { colors, space } = useTheme();
  const when = (iso: string) => `${formatDay(iso, i18n.language)} · ${formatTime(iso, i18n.language)}`;
  const go = (pathname: '/order/[id]' | '/order/[id]/pay') => { closeSheet(); router.push({ pathname, params: { id: p.orderId } }); };
  const lines: [string, string | null | undefined][] = [
    [t('payments.method'), p.channelName],
    [t('payments.number'), p.msisdn ? localPhone(p.msisdn) : null],
    [t('payments.order'), t('orders.number', { number: p.orderNumber })],
    [role === 'seller' ? t('orders.buyer') : t('orders.shop'), whoOf(p, role)],
    [t('payments.bill'), p.billReference],
    [t('payments.receipt'), p.receipt],
    [t('payments.started'), when(p.createdAt)],
    [p.status === 'SUCCEEDED' ? t('payments.paidAt') : t('payments.endedAt'), p.settledAt ? when(p.settledAt) : null],
    [t('payments.message'), p.status === 'SUCCEEDED' ? null : p.message],
  ];
  return (
    <View accessibilityViewIsModal style={{ gap: space.sm, paddingBottom: space.xs }} testID="payment-details">
      <Text variant="heading" accessibilityRole="header">{formatTzs(p.amountTzs)}</Text>
      <Text variant="bodyStrong" color={paymentColor(p.status, colors)}>{t(`payments.status.${p.status}`)}</Text>
      {p.status === 'HELD' ? <Text muted>{t('pay.heldBody')}</Text> : null}
      {lines.filter(([, v]) => v).map(([label, value]) => (
        <View key={label} style={styles.line}>
          <Text muted style={styles.fill}>{label}</Text>
          <Text selectable style={styles.value}>{value}</Text>
        </View>
      ))}
      {p.status === 'SUCCEEDED' ? (
        <Button label={t('receipt.open')} onPress={() => { closeSheet(); router.push({ pathname: '/order/[id]/receipt', params: { id: p.orderId } }); }}
          testID="payment-receipt" />
      ) : null}
      {role === 'buyer' && p.orderStatus === 'AWAITING_PAYMENT' && p.status !== 'HELD' ? (
        <Button label={t('payments.continue')} onPress={() => go('/order/[id]/pay')} testID="payment-continue" />
      ) : null}
      <Button kind="secondary" label={t('payments.seeOrder')} onPress={() => go('/order/[id]')} testID="payment-order" />
      <Button kind="tertiary" label={t('common.close')} onPress={closeSheet} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  textCenter: { textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: radii.lg, padding: 12 },
  tile: { width: 44, height: 44, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  value: { flexShrink: 1, textAlign: 'right' },
});
