// My shop → Orders (App Flow §16.9 step 3; BR-SH-11; K6 P3.5): the shop's orders by state — To do
// (paid, waiting to be sent or picked up), On the way, Done (delivered and completed), and
// Cancelled & problems — each with the buyer, what they bought, the total and any flag (Refund
// owed, Handover locked). An order opens its page, where the seller acts on it. Unpaid orders are
// not listed: the stock is only held for them. Pull to refresh; more load near the end.
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/errors';
import { useOrders } from '@/api/orders';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { Header } from '@/components/Header';
import { OrderRow } from '@/components/orders/OrderRow';
import { Screen } from '@/components/Screen';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { useTheme } from '@/theme/ThemeProvider';
import { maxFontScale, touchTarget } from '@/theme/tokens';

const FILTERS = [
  { key: 'todo', status: 'PAID,READY_FOR_PICKUP' },
  { key: 'onTheWay', status: 'SENT' },
  { key: 'done', status: 'DELIVERED,COMPLETED' },
  { key: 'closed', status: 'CANCELLED,PROBLEM_RAISED,REFUNDED' },
] as const;
type Filter = (typeof FILTERS)[number]['key'];

export default function ShopOrdersScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, space } = useTheme();
  const [filter, setFilter] = useState<Filter>('todo');
  const status = FILTERS.find((f) => f.key === filter)!.status;
  const orders = useOrders('seller', status);
  const items = orders.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={t('shopOrders.title')} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsScroll}
        contentContainerStyle={[styles.chips, { paddingBottom: space.sm }]} accessibilityRole="tablist">
        {FILTERS.map((f) => {
          const on = f.key === filter;
          return (
            <Pressable key={f.key} onPress={() => setFilter(f.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}
              testID={`shop-orders-${f.key}`}
              style={[styles.chip, { backgroundColor: on ? colors.primary : colors.surface, borderColor: on ? colors.primary : colors.border }]}>
              <Text variant="chip" color={on ? colors.onPrimary : colors.text} maxFontSizeMultiplier={maxFontScale.compact}>
                {t(`shopOrders.filter.${f.key}`)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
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
            <OrderRow order={item} seller onPress={() => router.push({ pathname: '/order/[id]', params: { id: item.id } })} />
          )}
          ListEmptyComponent={<EmptyState doodle="shop" title={t(`shopOrders.empty.${filter}`)} fill={false} style={{ marginTop: space.xl }} />}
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
  chipsScroll: { flexGrow: 0 },
  chips: { gap: 8 },
  chip: { borderRadius: 17, borderWidth: 1, paddingHorizontal: 14, minHeight: touchTarget - 8, justifyContent: 'center' },
});
