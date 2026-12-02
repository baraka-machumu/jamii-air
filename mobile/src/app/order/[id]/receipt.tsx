// Receipt (App Flow §16.14; K6 P8), from a paid order's page or a paid payment, for the buyer and the
// seller: the receipt on screen as the PDF shows it (receipt number, when it was paid, the shop, the
// buyer, how it comes, the items, the totals and the payment), with
//
// - Download PDF: the API signs a 10-minute link and the phone's browser saves the PDF (no print
//   module in the app, so this ships over EAS Update);
// - Share: the receipt as text, to WhatsApp, SMS or anywhere the phone offers.
//
// An unpaid order has no receipt yet; the page says so.
import { useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Linking, ScrollView, Share, StyleSheet, View } from 'react-native';
import { ApiError, errorMessage } from '@/api/errors';
import { type Order, type PaymentCard, receiptUrl, usePayments } from '@/api/orders';
import { Button } from '@/components/Button';
import { Header } from '@/components/Header';
import { useAction } from '@/components/orders/parts';
import { Screen } from '@/components/Screen';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { showToast } from '@/components/Toast';
import { formatTzs } from '@/i18n/format';
import { useLiveOrder } from '@/orders/live';
import { useTheme } from '@/theme/ThemeProvider';

const when = (iso: string, language: string) =>
  new Date(iso).toLocaleString(language, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

/** "0754 •••456": enough for the payer to recognise their number. */
const masked = (msisdn: string) => {
  const local = msisdn.replace(/\D/g, '').replace(/^255/, '0');
  return `${local.slice(0, 4)} •••${local.slice(-3)}`;
};

export default function ReceiptScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const { space } = useTheme();
  const order = useLiveOrder(id);
  const role = order.data?.myRole === 'SELLER' ? 'seller' : 'buyer';
  const payments = usePayments(role, { status: 'SUCCEEDED', orderId: id });

  let body: ReactNode;
  if (!order.data || payments.isPending) {
    const gone = order.error instanceof ApiError && order.error.status === 404;
    body = order.isError ? (
      <View style={[styles.center, { gap: space.sm }]}>
        <Text muted style={styles.textCenter}>{gone ? t('errors.ORDER_NOT_FOUND') : errorMessage(order.error, t)}</Text>
        {gone ? null : <Button kind="secondary" label={t('common.retry')} onPress={() => void order.refetch()} />}
      </View>
    ) : <Spinner style={styles.center} />;
  } else if (!order.data.paidAt || order.data.myRole === 'AGENT') {
    body = <View style={styles.center}><Text muted style={styles.textCenter}>{t('receipt.notPaid')}</Text></View>;
  } else {
    const paid = (payments.data?.pages.flatMap((p) => p.items) ?? []).slice().reverse();
    body = <ReceiptPage order={order.data} payments={paid} />;
  }
  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={t('receipt.title')} />
      {body}
    </Screen>
  );
}

function ReceiptPage({ order, payments }: { order: Order; payments: PaymentCard[] }) {
  const { t, i18n } = useTranslation();
  const { colors, space, radius } = useTheme();
  const { busy, run } = useAction();
  const lang = i18n.language;
  const number = order.bill?.reference ?? payments[0]?.billReference ?? `#${order.number}`;
  const buyer = order.buyer ? (order.buyer.displayName ? `${order.buyer.displayName} (@${order.buyer.username})` : `@${order.buyer.username}`)
    : t('receipt.erased');

  const facts: [string, string][] = [
    [t('receipt.number'), number],
    [t('receipt.paid'), when(order.paidAt!, lang)],
    [t('orders.shop'), order.shop?.shopName ?? ''],
    [t('orders.buyer'), buyer],
    [t('receipt.how'), t(`receipt.${order.fulfilment}`)],
    [t('receipt.status'), t(`orders.status.${order.status}`)],
  ];

  const download = () => run('download', async () => {
    const url = await receiptUrl(order.id, lang);
    if (!(await Linking.openURL(url).then(() => true, () => false))) throw new Error('open');
    showToast(t('receipt.downloading'));
  });

  const share = () => {
    const lines = [
      t('receipt.shareHeading', { number }),
      `${t('orders.titleNumber', { number: order.number })} · ${order.shop?.shopName ?? ''}`,
      `${t('receipt.paid')}: ${when(order.paidAt!, lang)}`,
      '',
      ...order.items.map((i) => t('receipt.shareLine', {
        quantity: i.quantity, name: i.optionLabel ? `${i.name} (${i.optionLabel})` : i.name, amount: formatTzs(i.priceTzs * i.quantity),
      })),
      ...(order.fulfilment === 'DELIVERY' ? [`${t('receipt.delivery')}: ${formatTzs(order.deliveryTzs)}`] : []),
      `${t('receipt.total')}: ${formatTzs(order.totalTzs)}`,
      ...payments.map((p) => [p.channelName, p.receipt ? `${t('receipt.reference')} ${p.receipt}` : null].filter(Boolean).join(' · ')),
    ];
    Share.share({ message: lines.join('\n'), title: t('receipt.shareHeading', { number }) }).catch((e: unknown) => {
      Alert.alert(t('shops.actionFailed'), errorMessage(e, t));
    });
  };

  const card = { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.lg };
  return (
    <ScrollView contentContainerStyle={{ gap: space.md, paddingBottom: space.lg }} testID="receipt">
      <View style={[styles.card, card]}>
        <View style={[styles.band, { backgroundColor: colors.brand, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg }]}>
          <Text variant="heading" color={colors.onBrand}>Kidili</Text>
          <View style={styles.bandRight}>
            <Text variant="bodyStrong" color={colors.onBrand}>{t('receipt.title')}</Text>
            <Text variant="caption" color={colors.onBrand}>{t('orders.titleNumber', { number: order.number })}</Text>
          </View>
        </View>

        <View style={[styles.section, { gap: space.xs }]}>
          {facts.map(([label, value]) => (
            <View key={label} style={styles.line}>
              <Text muted style={styles.label}>{label}</Text>
              <Text variant="bodyStrong" selectable style={styles.value}>{value}</Text>
            </View>
          ))}
        </View>

        <View style={[styles.section, styles.rule, { borderColor: colors.border, gap: space.xs }]}>
          {order.items.map((i, n) => (
            <View key={`${i.optionId ?? n}`} style={styles.line} accessible
              accessibilityLabel={t('receipt.shareLine', { quantity: i.quantity, name: i.name, amount: formatTzs(i.priceTzs * i.quantity) })}>
              <View style={styles.fill}>
                <Text>{i.optionLabel ? `${i.name} (${i.optionLabel})` : i.name}</Text>
                <Text variant="caption" muted>{i.quantity} × {formatTzs(i.priceTzs)}</Text>
              </View>
              <Text>{formatTzs(i.priceTzs * i.quantity)}</Text>
            </View>
          ))}
        </View>

        <View style={[styles.section, styles.rule, { borderColor: colors.border, gap: 4 }]}>
          <View style={styles.line}><Text muted style={styles.fill}>{t('receipt.items')}</Text><Text>{formatTzs(order.itemsTzs)}</Text></View>
          {order.fulfilment === 'DELIVERY' ? (
            <View style={styles.line}><Text muted style={styles.fill}>{t('receipt.delivery')}</Text><Text>{formatTzs(order.deliveryTzs)}</Text></View>
          ) : null}
          <View style={styles.line}>
            <Text variant="title" style={styles.fill}>{t('receipt.total')}</Text>
            <Text variant="title" testID="receipt-total">{formatTzs(order.totalTzs)}</Text>
          </View>
        </View>

        {payments.map((p) => (
          <View key={p.id} style={[styles.section, styles.rule, { borderColor: colors.border, gap: space.xs }]}>
            <Text variant="bodyStrong" color={colors.brand}>{t('receipt.payment')}</Text>
            {([
              [t('payments.method'), p.channelName],
              [t('receipt.amount'), formatTzs(p.amountTzs)],
              [t('receipt.reference'), p.receipt],
              [t('payments.number'), p.msisdn ? masked(p.msisdn) : null],
              [t('payments.paidAt'), p.settledAt ? when(p.settledAt, lang) : null],
            ] as [string, string | null][]).filter(([, v]) => v).map(([label, value], n) => (
              <View key={n} style={styles.line}>
                <Text muted style={styles.label}>{label}</Text>
                <Text selectable style={styles.value}>{value}</Text>
              </View>
            ))}
          </View>
        ))}

        <View style={[styles.section, styles.rule, { borderColor: colors.border }]}>
          <Text variant="caption" muted>{t('receipt.note')}</Text>
        </View>
      </View>

      <Button label={t('receipt.download')} onPress={() => void download()} loading={busy === 'download'} testID="receipt-download" />
      <Button kind="secondary" label={t('receipt.share')} onPress={share} testID="receipt-share" />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  textCenter: { textAlign: 'center' },
  card: { borderWidth: 1, overflow: 'hidden' },
  band: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 14 },
  bandRight: { alignItems: 'flex-end' },
  section: { paddingHorizontal: 16, paddingVertical: 12 },
  rule: { borderTopWidth: 1 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  label: { width: 120 },
  value: { flex: 1, textAlign: 'right' },
});
