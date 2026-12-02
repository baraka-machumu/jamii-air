// My shop → Transactions (App Flow §16.14; K6 P8): every order of the shop from the moment it is
// placed, newest first, with the buyer's name, what they bought, the total, and the state: Waiting for
// payment until the money comes (owner, 2026-12-02), then Paid with the channel. All / Paid / Waiting
// for payment / Cancelled, and one day or all days (from Sales summary a day opens here). Only the
// seller's own shop: the API lists no one else's. Live: a new order or payment refreshes the list.
import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/errors';
import { type DayRange, useOrders } from '@/api/orders';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { Header } from '@/components/Header';
import { Icon } from '@/components/Icon';
import { pickDays, rangeLabel } from '@/components/orders/DaysSheet';
import { FilterChips } from '@/components/orders/FilterChips';
import { OrderRow } from '@/components/orders/OrderRow';
import { Screen } from '@/components/Screen';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { useTheme } from '@/theme/ThemeProvider';
import { touchTarget } from '@/theme/tokens';

const FILTERS = [
  { key: 'all', status: null },
  { key: 'paid', status: 'PAID,READY_FOR_PICKUP,SENT,DELIVERED,COMPLETED,PROBLEM_RAISED' },
  { key: 'waiting', status: 'AWAITING_PAYMENT' },
  { key: 'closed', status: 'CANCELLED,REFUNDED' },
] as const;
type Filter = (typeof FILTERS)[number]['key'];

export default function ShopTransactionsScreen() {
  const params = useLocalSearchParams<{ from?: string; to?: string; filter?: Filter }>();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { colors, space, radius } = useTheme();
  const [filter, setFilter] = useState<Filter>(params.filter ?? 'all');
  const [range, setRange] = useState<DayRange | null>(params.from ? { from: params.from, to: params.to ?? params.from } : null);
  const orders = useOrders('seller', FILTERS.find((f) => f.key === filter)!.status, range);
  const items = orders.data?.pages.flatMap((p) => p.items) ?? [];
  const oneDay = !!range && range.from === range.to;

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={t('shopTransactions.title')} />
      <View style={[styles.days, { gap: space.xs, marginBottom: space.sm }]}>
        <Pressable onPress={() => pickDays(range, setRange, { single: true })} accessibilityRole="button" testID="transactions-day"
          accessibilityLabel={`${t('shopTransactions.pickDay')}: ${range ? rangeLabel(range, i18n.language, t) : t('shopTransactions.allDays')}`}
          style={[styles.dayButton, { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius.md }]}>
          <Icon name="calendar" size={18} color={colors.primary} />
          <Text variant="bodyStrong">{range ? rangeLabel(range, i18n.language, t) : t('shopTransactions.allDays')}</Text>
        </Pressable>
        {range ? (
          <Pressable onPress={() => setRange(null)} accessibilityRole="button" accessibilityLabel={t('shopTransactions.allDays')}
            testID="transactions-all-days" hitSlop={8}
            style={[styles.clear, { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius.md }]}>
            <Icon name="close" size={18} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      <FilterChips testID="transactions" value={filter} onChange={setFilter}
        options={FILTERS.map((f) => ({ key: f.key, label: t(`shopTransactions.filter.${f.key}`) }))} />
      {orders.isPending ? <Spinner style={styles.center} /> : orders.isError && items.length === 0 ? (
        <View style={[styles.center, { gap: space.sm }]}>
          <Text muted style={styles.textCenter}>{errorMessage(orders.error, t)}</Text>
          <Button kind="secondary" label={t('common.retry')} onPress={() => void orders.refetch()} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(o) => o.id}
          contentContainerStyle={{ gap: space.xs, paddingBottom: space.lg, flexGrow: 1 }}
          renderItem={({ item }) => (
            <OrderRow order={item} seller showTime={oneDay}
              onPress={() => router.push({ pathname: '/order/[id]', params: { id: item.id } } as unknown as Href)} />
          )}
          ListEmptyComponent={<EmptyState doodle="shop" title={t(`shopTransactions.empty.${filter}`)} fill={false} style={{ marginTop: space.xl }} />}
          onEndReached={() => { if (orders.hasNextPage && !orders.isFetchingNextPage) void orders.fetchNextPage(); }}
          onEndReachedThreshold={0.5}
          ListFooterComponent={orders.isFetchingNextPage ? <ActivityIndicator style={{ margin: space.md }} color={colors.textMuted} /> : null}
          refreshControl={<RefreshControl refreshing={orders.isRefetching && !orders.isFetchingNextPage} onRefresh={() => void orders.refetch()}
            tintColor={colors.textMuted} />}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  textCenter: { textAlign: 'center' },
  days: { flexDirection: 'row', alignItems: 'center' },
  dayButton: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, paddingHorizontal: 12, minHeight: touchTarget },
  clear: { width: touchTarget, height: touchTarget, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
