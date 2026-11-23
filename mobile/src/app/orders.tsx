// My orders (App Flow §16.8 step 6; BR-SH-10; K6 P3.4), from the profile menu: every order you
// placed, newest first, with its state and any flag (Refund owed…). An order opens its page. More
// load near the end; pull to refresh. Empty: a drawing, a line and Go shopping.
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/errors';
import { useOrders } from '@/api/orders';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { Header } from '@/components/Header';
import { OrderRow } from '@/components/orders/OrderRow';
import { Screen } from '@/components/Screen';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { useHomeSection } from '@/stores/home';
import { useTheme } from '@/theme/ThemeProvider';

export default function MyOrdersScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, space } = useTheme();
  const orders = useOrders('buyer');
  const items = orders.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={t('orders.mine')} />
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
          renderItem={({ item }) => <OrderRow order={item} onPress={() => router.push({ pathname: '/order/[id]', params: { id: item.id } })} />}
          ListEmptyComponent={
            <EmptyState doodle="shop" title={t('orders.emptyTitle')} body={t('orders.emptyBody')}
              action={{ label: t('cart.goShopping'), onPress: () => { useHomeSection.setState({ section: 'shops' }); router.dismissTo('/'); } }} />
          }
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
});
