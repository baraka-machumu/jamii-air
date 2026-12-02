// My shop → Sales summary (App Flow §16.14; K6 P8): what the shop took in, day by day.
//
// - The range: Today, 7 days, 30 days, This month, or Pick dates (at most 93 days), Tanzania time.
// - The headline: money received into the shop's Lipa account in the range; under it orders paid,
//   orders placed (unpaid ones too), cancelled, delivered.
// - Day by day, newest first: each day's money with a thin bar against the range's best day, and its
//   orders paid and placed. A day opens Transactions for that day.
//
// The numbers are the API's (GET /me/sales); a new order or payment reads them again (live).
import { type Href, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/errors';
import { addDays, type DayRange, type Sales, type SalesDay, tzToday, useSales } from '@/api/orders';
import { Button } from '@/components/Button';
import { Header } from '@/components/Header';
import { Icon } from '@/components/Icon';
import { pickDays, rangeLabel } from '@/components/orders/DaysSheet';
import { FilterChips } from '@/components/orders/FilterChips';
import { Screen } from '@/components/Screen';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { formatTzs } from '@/i18n/format';
import { formatDay } from '@/i18n/time';
import { useTheme } from '@/theme/ThemeProvider';
import { radius as radii } from '@/theme/tokens';

type Preset = 'today' | 'week' | 'month' | 'thisMonth' | 'custom';

function presetRange(p: Exclude<Preset, 'custom'>, today = tzToday()): DayRange {
  if (p === 'today') return { from: today, to: today };
  if (p === 'week') return { from: addDays(today, -6), to: today };
  if (p === 'month') return { from: addDays(today, -29), to: today };
  return { from: `${today.slice(0, 8)}01`, to: today };
}

export default function ShopSalesScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { colors, space } = useTheme();
  const [preset, setPreset] = useState<Preset>('week');
  const [custom, setCustom] = useState<DayRange | null>(null);
  const range = preset === 'custom' && custom ? custom : presetRange(preset === 'custom' ? 'week' : preset);
  const sales = useSales(range);

  const choose = (p: Preset) => {
    if (p !== 'custom') { setPreset(p); return; }
    pickDays(custom ?? range, (r) => { setCustom(r); setPreset('custom'); });
  };
  const transactions = (r: DayRange, filter?: string) =>
    router.push({ pathname: '/shop-transactions', params: { ...r, ...(filter ? { filter } : {}) } } as unknown as Href);

  const options = (['today', 'week', 'month', 'thisMonth', 'custom'] as const).map((key) => ({
    key, label: key === 'custom' && preset === 'custom' && custom ? rangeLabel(custom, i18n.language, t) : t(`shopSales.range.${key}`),
  }));

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={t('shopSales.title')} />
      <FilterChips testID="sales-range" value={preset} onChange={choose} options={options} />
      {sales.isPending ? <Spinner style={styles.center} /> : sales.isError && !sales.data ? (
        <View style={[styles.center, { gap: space.sm }]}>
          <Text muted style={styles.textCenter}>{errorMessage(sales.error, t)}</Text>
          <Button kind="secondary" label={t('common.retry')} onPress={() => void sales.refetch()} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ gap: space.md, paddingBottom: space.lg }}
          refreshControl={<RefreshControl refreshing={sales.isRefetching} onRefresh={() => void sales.refetch()} tintColor={colors.textMuted} />}>
          <Totals totals={sales.data.totals} label={rangeLabel(range, i18n.language, t)} />
          <Button kind="secondary" label={t('shopSales.seeTransactions')} onPress={() => transactions(range)} testID="sales-transactions" />
          <Days days={sales.data.days} onDay={(day) => transactions({ from: day, to: day })} />
        </ScrollView>
      )}
    </Screen>
  );
}

function Totals({ totals, label }: { totals: Sales['totals']; label: string }) {
  const { t } = useTranslation();
  const { colors, space, radius } = useTheme();
  const tiles: [string, number, string][] = [
    [t('shopSales.ordersPaid'), totals.ordersPaid, 'paid'],
    [t('shopSales.ordersPlaced'), totals.ordersPlaced, 'placed'],
    [t('shopSales.cancelled'), totals.ordersCancelled, 'cancelled'],
    [t('shopSales.delivered'), totals.ordersDelivered, 'delivered'],
  ];
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.lg, gap: space.sm }]}
      testID="sales-totals">
      <View accessible accessibilityLabel={`${t('shopSales.received')}, ${label}: ${formatTzs(totals.receivedTzs)}`}>
        <Text variant="caption" muted>{t('shopSales.received')} · {label}</Text>
        <Text variant="display" testID="sales-received">{formatTzs(totals.receivedTzs)}</Text>
      </View>
      <View style={styles.tiles}>
        {tiles.map(([name, value, id]) => (
          <View key={id} style={[styles.tile, { backgroundColor: colors.surfaceMuted, borderRadius: radius.md }]} accessible
            accessibilityLabel={`${name}: ${value}`} testID={`sales-${id}`}>
            <Text variant="title">{value}</Text>
            <Text variant="caption" muted numberOfLines={1}>{name}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function Days({ days, onDay }: { days: SalesDay[]; onDay: (day: string) => void }) {
  const { t, i18n } = useTranslation();
  const { colors, space } = useTheme();
  // Bars are measured against the best day in view; a range with no money draws none.
  const best = useMemo(() => Math.max(0, ...days.map((d) => d.receivedTzs)), [days]);
  return (
    <View style={{ gap: space.xs }}>
      <Text variant="title" accessibilityRole="header">{t('shopSales.days')}</Text>
      {days.map((d) => {
        const quiet = d.ordersPlaced === 0 && d.ordersPaid === 0 && d.payments === 0;
        const day = formatDay(`${d.day}T12:00:00`, i18n.language);
        const line = quiet ? t('shopSales.nothing') : t('shopSales.dayLine', { paid: d.ordersPaid, placed: d.ordersPlaced });
        return (
          <Pressable key={d.day} onPress={() => onDay(d.day)} accessibilityRole="button" testID={`sales-day-${d.day}`}
            accessibilityLabel={`${day}: ${formatTzs(d.receivedTzs)}, ${line}`}
            style={({ pressed }) => [styles.day, { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.8 : 1 }]}>
            <View style={styles.fill}>
              <View style={styles.dayTop}>
                <Text variant="bodyStrong" style={styles.fill} numberOfLines={1}>{day}</Text>
                <Text variant="bodyStrong" muted={d.receivedTzs === 0}>{formatTzs(d.receivedTzs)}</Text>
              </View>
              {best > 0 ? (
                <View style={[styles.track, { backgroundColor: colors.surfaceMuted }]}>
                  {d.receivedTzs > 0 ? (
                    <View style={[styles.bar, { backgroundColor: colors.brand, width: `${Math.max(2, (d.receivedTzs / best) * 100)}%` }]} />
                  ) : null}
                </View>
              ) : null}
              <Text variant="caption" muted>{line}</Text>
            </View>
            <View style={styles.chevron}><Icon name="back" size={16} color={colors.textMuted} /></View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  textCenter: { textAlign: 'center' },
  card: { borderWidth: 1, padding: 16 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { flexGrow: 1, flexBasis: '45%', paddingHorizontal: 12, paddingVertical: 10, gap: 2 },
  day: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: radii.lg, padding: 12 },
  dayTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  track: { height: 6, borderRadius: 3, marginVertical: 6, overflow: 'hidden' },
  bar: { height: 6, borderRadius: 3 },
  chevron: { transform: [{ rotate: '180deg' }] },
});
