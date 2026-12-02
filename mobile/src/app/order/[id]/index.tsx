// Order (App Flow §16.8 step 6, §16.9 steps 3 and 6; design §6, §9, §10; K6 P3.4–P3.6), from My
// orders, My shop → Orders, Deliveries, Activity or a push. One page for the three people on an
// order, as the API names them (`myRole`):
//
// - the buyer: the state, what to do now (src/components/orders/panels.tsx), the shop with
//   Message, the agent with Message, the items and totals, the timeline;
// - the seller: the same, with the buyer (Message, Call), the address, and the seller's buttons;
// - the delivery agent: the address with Open in maps, the buyer's phone (Call), the items, and
//   the delivery's buttons.
//
// The page follows the order live (src/orders/live.ts); pull to refresh reads it again.
import { useQueryClient } from '@tanstack/react-query';
import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { ApiError, errorMessage } from '@/api/errors';
import { type Order, refreshOrder, useOrderEvents } from '@/api/orders';
import { Button } from '@/components/Button';
import { Header } from '@/components/Header';
import { BuyerPanel, DeliveryActions, SellerPanel } from '@/components/orders/panels';
import { Address, Items, Person } from '@/components/orders/parts';
import { statusColor } from '@/components/orders/status';
import { Timeline } from '@/components/orders/Timeline';
import { Screen } from '@/components/Screen';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { formatDay, formatTime } from '@/i18n/time';
import { useLiveOrder } from '@/orders/live';
import { useTheme } from '@/theme/ThemeProvider';

export default function OrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const { space } = useTheme();
  const order = useLiveOrder(id);

  if (!order.data) {
    const gone = order.error instanceof ApiError && order.error.status === 404;
    return (
      <Screen edges={['top', 'bottom']}>
        <Header title={t('orders.order')} />
        <View style={[styles.center, { gap: space.sm }]}>
          {order.isError ? (
            <>
              <Text muted style={styles.textCenter}>{gone ? t('errors.ORDER_NOT_FOUND') : errorMessage(order.error, t)}</Text>
              {gone ? null : <Button kind="secondary" label={t('common.retry')} onPress={() => void order.refetch()} />}
            </>
          ) : <Spinner />}
        </View>
      </Screen>
    );
  }
  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={t('orders.titleNumber', { number: order.data.number })} />
      <OrderPage order={order.data} refreshing={order.isRefetching} />
    </Screen>
  );
}

function OrderPage({ order, refreshing }: { order: Order; refreshing: boolean }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, space } = useTheme();
  const events = useOrderEvents(order.id);
  const d = order.delivery;
  const buyer = order.myRole === 'BUYER';
  const agentName = d?.agent ? d.agent.displayName || `@${d.agent.username}` : null;

  return (
    <ScrollView contentContainerStyle={{ gap: space.md, paddingBottom: space.lg }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => refreshOrder(queryClient, order.id)} tintColor={colors.textMuted} />}>
      <View style={{ gap: 2 }} accessible accessibilityLiveRegion="polite" testID="order-status">
        <Text variant="title" color={statusColor(order.status, colors)}>{t(`orders.status.${order.status}`)}</Text>
        {d && order.fulfilment === 'DELIVERY' && d.status !== 'UNASSIGNED' && order.status !== 'CANCELLED' ? (
          <Text muted>{t(`orders.delivery.${d.status}`)}</Text>
        ) : null}
        <Text variant="caption" muted>
          {t('orders.placed', { day: formatDay(order.createdAt, i18n.language), time: formatTime(order.createdAt, i18n.language) })}
        </Text>
      </View>

      {buyer ? <BuyerPanel order={order} /> : order.myRole === 'SELLER' ? <SellerPanel order={order} /> : <DeliveryActions order={order} />}

      {buyer && order.shop ? (
        <Person role={t('orders.shop')} name={order.shop.shopName} username={order.shop.username} avatarUrl={order.shop.avatarUrl}
          userId={order.shop.sellerId} testID="order-shop" />
      ) : null}
      {!buyer && order.buyer ? (
        <Person role={t('orders.buyer')} name={order.buyer.displayName || `@${order.buyer.username}`} username={order.buyer.username}
          avatarUrl={order.buyer.avatarUrl} userId={order.buyer.id} phone={order.phone} testID="order-buyer" />
      ) : null}
      {order.myRole === 'AGENT' && order.shop ? (
        <Person role={t('orders.shop')} name={order.shop.shopName} username={order.shop.username} avatarUrl={order.shop.avatarUrl}
          userId={order.shop.sellerId} testID="order-shop" />
      ) : null}
      {d?.agent && agentName && order.myRole !== 'AGENT' && !(order.myRole === 'SELLER' && d.agentIsSeller) ? (
        <Person role={d.agentIsSeller ? t('orders.agentIsShop') : t('orders.agent')} name={agentName} username={d.agent.username}
          avatarUrl={d.agent.avatarUrl} userId={d.agent.id} testID="order-agent" />
      ) : null}

      {buyer ? null : <Address order={order} />}
      <Items order={order} />
      {order.paidAt && order.myRole !== 'AGENT' ? (
        <Button kind="secondary" label={t('receipt.open')} testID="order-receipt"
          onPress={() => router.push({ pathname: '/order/[id]/receipt', params: { id: order.id } })} />
      ) : null}
      {buyer ? (
        <Button kind="tertiary" label={t('payments.forOrder')} testID="order-payments"
          onPress={() => router.push({ pathname: '/payments', params: { orderId: order.id } } as unknown as Href)} />
      ) : null}

      {events.data && events.data.length ? (
        <View style={{ gap: space.sm }}>
          <Text variant="title" accessibilityRole="header">{t('orders.timeline')}</Text>
          <Timeline events={events.data} />
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  textCenter: { textAlign: 'center' },
});
