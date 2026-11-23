// Deliveries (App Flow §16.9 step 6; BR-SH-17; design §9; K6 P3.6), from the profile menu for anyone
// who delivers for a shop or has been asked to. Invitations first (**Accept** / **Decline**), then
// the deliveries assigned to you — the order, the shop, the address and the state — open ones by
// default, all of them with *Show finished*. A delivery opens the order's page, where you collect
// it, start the trip, take the buyer's code or say you couldn't deliver.
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { type AgentShop, answerInvite, type MyDelivery, useAgentShops, useMyDeliveries } from '@/api/deliveries';
import { errorMessage } from '@/api/errors';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { Header } from '@/components/Header';
import { Icon } from '@/components/Icon';
import { Screen } from '@/components/Screen';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { showToast } from '@/components/Toast';
import { formatDay } from '@/i18n/time';
import { useTheme } from '@/theme/ThemeProvider';

export default function DeliveriesScreen() {
  const { t } = useTranslation();
  const { colors, space } = useTheme();
  const [all, setAll] = useState(false);
  const shops = useAgentShops();
  const deliveries = useMyDeliveries(all);
  const invites = (shops.data ?? []).filter((s) => s.status === 'INVITED');
  const working = (shops.data ?? []).filter((s) => s.status === 'ACTIVE');
  const items = deliveries.data ?? [];
  const refresh = () => { void shops.refetch(); void deliveries.refetch(); };

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={t('deliveries.title')} />
      <ScrollView contentContainerStyle={{ gap: space.md, paddingBottom: space.lg, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={shops.isRefetching || deliveries.isRefetching} onRefresh={refresh} tintColor={colors.textMuted} />}>
        {invites.length ? (
          <View style={{ gap: space.sm }}>
            <Text variant="title" accessibilityRole="header">{t('deliveries.invites')}</Text>
            {invites.map((s) => <Invite key={s.sellerId} shop={s} />)}
          </View>
        ) : null}

        {working.length ? (
          <Text variant="caption" muted>{t('deliveries.for', { shops: working.map((s) => s.shopName).join(', ') })}</Text>
        ) : null}

        <View style={styles.switchRow}>
          <Text variant="title" accessibilityRole="header" style={styles.fill}>{t('deliveries.assigned')}</Text>
          <Text variant="caption" muted>{t('deliveries.showFinished')}</Text>
          <Switch value={all} onValueChange={setAll} accessibilityLabel={t('deliveries.showFinished')} testID="deliveries-all" />
        </View>
        {deliveries.isPending ? <Spinner /> : deliveries.isError ? (
          <View style={{ gap: space.xs }}>
            <Text muted>{errorMessage(deliveries.error, t)}</Text>
            <Button kind="secondary" label={t('common.retry')} onPress={refresh} />
          </View>
        ) : items.length === 0 ? (
          <EmptyState doodle="shop" title={t('deliveries.emptyTitle')} body={working.length ? t('deliveries.emptyBody') : t('deliveries.emptyNoShop')}
            fill={false} />
        ) : (
          <View style={{ gap: space.xs }}>{items.map((d) => <DeliveryRow key={d.orderId} delivery={d} />)}</View>
        )}
      </ScrollView>
    </Screen>
  );
}

function Invite({ shop }: { shop: AgentShop }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { colors, space, radius } = useTheme();
  const [busy, setBusy] = useState<'accept' | 'decline' | null>(null);
  const answer = async (accept: boolean) => {
    setBusy(accept ? 'accept' : 'decline');
    try {
      await answerInvite(queryClient, shop.sellerId, accept);
      showToast(accept ? t('deliveries.accepted', { shop: shop.shopName }) : t('deliveries.declined'));
    } catch (e) {
      Alert.alert(t('shops.actionFailed'), errorMessage(e, t));
    } finally {
      setBusy(null);
    }
  };
  return (
    <View style={[styles.card, { borderColor: colors.primary, backgroundColor: colors.surface, borderRadius: radius.md, gap: space.sm }]}
      testID={`invite-${shop.sellerId}`}>
      <View style={styles.line}>
        <Avatar uri={shop.avatarUrl} name={shop.username} size={40} />
        <Text style={styles.fill}>{t('deliveries.inviteBody', { shop: shop.shopName })}</Text>
      </View>
      <View style={[styles.line, { gap: space.xs }]}>
        <Button kind="secondary" label={t('deliveries.decline')} onPress={() => void answer(false)} loading={busy === 'decline'} disabled={!!busy}
          style={styles.fill} testID={`invite-decline-${shop.sellerId}`} />
        <Button label={t('deliveries.accept')} onPress={() => void answer(true)} loading={busy === 'accept'} disabled={!!busy}
          style={styles.fill} testID={`invite-accept-${shop.sellerId}`} />
      </View>
    </View>
  );
}

function DeliveryRow({ delivery }: { delivery: MyDelivery }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { colors, radius } = useTheme();
  const state = t(`orders.delivery.${delivery.deliveryStatus}`);
  const where = delivery.address ? [delivery.address.text, delivery.address.region].filter(Boolean).join(', ') : t('orders.pickupTitle');
  return (
    <Pressable onPress={() => router.push({ pathname: '/order/[id]', params: { id: delivery.orderId } })} accessibilityRole="button"
      accessibilityLabel={`${t('orders.number', { number: delivery.number })}, ${delivery.shop?.shopName ?? ''}, ${where}, ${state}`}
      testID={`delivery-${delivery.orderId}`}
      style={({ pressed }) => [styles.card, styles.line, { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius.lg,
        opacity: pressed ? 0.8 : 1 }]}>
      <Icon name="truck" color={colors.primary} />
      <View style={styles.fill}>
        <Text variant="bodyStrong" numberOfLines={1}>{t('orders.number', { number: delivery.number })} · {delivery.shop?.shopName ?? ''}</Text>
        <Text variant="caption" numberOfLines={2}>{where}</Text>
        <Text variant="caption" color={colors.primary}>
          {state}{delivery.assignedAt ? ` · ${formatDay(delivery.assignedAt, i18n.language)}` : ''}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  card: { borderWidth: 1, padding: 12 },
});
