// Cart (App Flow §16.8 step 3; design §4; BR-SH-07, 09; K6 P3.1), from the cart in the Shops
// header or on a product. Grouped by shop, the shop most recently added to first; each line with
// its photo, option, price and a stepper (at 1 the minus is a bin). Prices and stock are checked
// each time it opens: a line says *Price changed* (with **Use the new price**), *Only 2 left*, *Out
// of stock* or *No longer on sale*, and that shop's **Checkout** waits until none is left. One
// shop, one order, one payment (P-1): each shop has its own items, delivery and total.
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/errors';
import { type CartLine, type CartShop, MAX_QUANTITY, setCartItem, useCart } from '@/api/orders';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { Header } from '@/components/Header';
import { Icon } from '@/components/Icon';
import { Stepper } from '@/components/orders/Stepper';
import { Screen } from '@/components/Screen';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { formatTzs } from '@/i18n/format';
import { useHomeSection } from '@/stores/home';
import { useTheme } from '@/theme/ThemeProvider';
import { radius as radii } from '@/theme/tokens';

export default function CartScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, space } = useTheme();
  const cart = useCart();

  let body;
  if (cart.isPending) {
    body = <Spinner style={styles.center} />;
  } else if (cart.isError && !cart.data) {
    body = (
      <View style={[styles.center, { gap: space.sm }]}>
        <Text muted style={styles.textCenter}>{errorMessage(cart.error, t)}</Text>
        <Button kind="secondary" label={t('common.retry')} onPress={() => void cart.refetch()} />
      </View>
    );
  } else if (!cart.data || cart.data.shops.length === 0) {
    body = (
      <EmptyState doodle="shop" title={t('cart.emptyTitle')} body={t('cart.emptyBody')}
        action={{ label: t('cart.goShopping'), onPress: () => { useHomeSection.setState({ section: 'shops' }); router.dismissTo('/'); } }} />
    );
  } else {
    body = (
      <ScrollView contentContainerStyle={{ gap: space.md, paddingBottom: space.lg }}
        refreshControl={<RefreshControl refreshing={cart.isRefetching} onRefresh={() => void cart.refetch()} tintColor={colors.textMuted} />}>
        {cart.data.shops.map((shop) => <ShopGroup key={shop.sellerId} shop={shop} />)}
      </ScrollView>
    );
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={t('cart.title')} />
      {body}
    </Screen>
  );
}

function ShopGroup({ shop }: { shop: CartShop }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, space, radius } = useTheme();
  const flagged = shop.lines.some((l) => l.flags.length > 0);
  const total = shop.itemsTzs + shop.deliveryFeeTzs;
  return (
    <View style={[styles.group, { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius.md, gap: space.sm }]}
      testID={`cart-shop-${shop.sellerId}`}>
      <View style={styles.line}>
        <Avatar uri={shop.avatarUrl} name={shop.username} size={32} />
        <Text variant="title" numberOfLines={1} style={styles.fill} accessibilityRole="header">{shop.shopName}</Text>
      </View>
      {shop.lines.map((line) => <Line key={line.optionId} line={line} />)}
      <View style={[styles.totals, { borderTopColor: colors.border }]}>
        <Row label={t('cart.items')} value={formatTzs(shop.itemsTzs)} />
        <Row label={t('cart.delivery')} value={shop.deliveryFeeTzs > 0 ? formatTzs(shop.deliveryFeeTzs) : t('cart.free')} />
        {shop.pickupAvailable ? <Text variant="caption" muted>{t('cart.pickupFree')}</Text> : null}
        <Row label={t('cart.total')} value={formatTzs(total)} strong />
      </View>
      {shop.canCheckout ? null : (
        <Text variant="caption" color={colors.danger} accessibilityRole="alert">
          {flagged ? t('cart.checkChanges') : t('cart.shopCantPay')}
        </Text>
      )}
      <Button label={t('cart.checkout')} disabled={!shop.canCheckout} testID={`cart-checkout-${shop.sellerId}`}
        onPress={() => router.push({ pathname: '/checkout/[sellerId]', params: { sellerId: shop.sellerId } })} />
    </View>
  );
}

function Line({ line }: { line: CartLine }) {
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  const gone = line.flags.includes('NOT_ON_SALE') || line.flags.includes('OUT_OF_STOCK');
  const priceChanged = line.flags.includes('PRICE_CHANGED');
  const label = line.optionLabel ? `${line.name}, ${line.optionLabel}` : line.name;

  const set = async (quantity: number) => {
    setBusy(true);
    try {
      await setCartItem(queryClient, line.optionId, quantity);
    } catch (e) {
      Alert.alert(t('shops.actionFailed'), errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  };
  const notes = [
    line.flags.includes('NOT_ON_SALE') ? t('cart.flag.NOT_ON_SALE') : null,
    line.flags.includes('OUT_OF_STOCK') ? t('cart.flag.OUT_OF_STOCK') : null,
    line.flags.includes('NOT_ENOUGH_STOCK') ? t('cart.flag.NOT_ENOUGH_STOCK', { count: line.stockLeft }) : null,
    priceChanged ? t('cart.flag.PRICE_CHANGED', { was: formatTzs(line.addedPriceTzs), now: formatTzs(line.priceTzs) }) : null,
  ].filter((n): n is string => !!n);

  return (
    <View style={styles.lineBlock} testID={`cart-line-${line.optionId}`}>
      <Pressable onPress={() => router.push({ pathname: '/product/[id]', params: { id: line.productId } })} accessibilityRole="button"
        accessibilityLabel={`${label}, ${formatTzs(line.priceTzs)}`} style={styles.line}>
        <View style={[styles.thumb, { backgroundColor: colors.surfaceMuted, opacity: gone ? 0.5 : 1 }]}>
          {line.cover?.thumbUrl ? (
            <Image source={{ uri: line.cover.thumbUrl }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
          ) : <Icon name="image" size={18} color={colors.textMuted} />}
        </View>
        <View style={styles.fill}>
          <Text variant="bodyStrong" numberOfLines={2}>{line.name}</Text>
          {line.optionLabel ? <Text variant="caption" muted>{line.optionLabel}</Text> : null}
          <Text variant="caption">{formatTzs(line.priceTzs)}</Text>
        </View>
      </Pressable>
      {notes.map((n) => <Text key={n} variant="caption" color={colors.danger} accessibilityRole="alert">{n}</Text>)}
      <View style={styles.actions}>
        {gone ? (
          <Button kind="secondary" label={t('cart.removeLine')} onPress={() => void set(0)} loading={busy} testID={`cart-remove-${line.optionId}`} />
        ) : (
          <Stepper value={line.quantity} max={Math.max(1, Math.min(line.stockLeft, MAX_QUANTITY))} disabled={busy} label={label}
            onChange={(q) => void set(q)} onRemove={() => void set(0)} testID={`cart-qty-${line.optionId}`} />
        )}
        {priceChanged && !gone ? (
          <Button kind="soft" label={t('cart.acceptPrice')} loading={busy} testID={`cart-accept-${line.optionId}`}
            onPress={() => void set(Math.min(line.quantity, Math.max(1, line.stockLeft)))} />
        ) : null}
      </View>
    </View>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.line}>
      <Text variant={strong ? 'bodyStrong' : 'body'} style={styles.fill}>{label}</Text>
      <Text variant={strong ? 'bodyStrong' : 'body'}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  textCenter: { textAlign: 'center' },
  group: { borderWidth: 1, padding: 14 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  lineBlock: { gap: 6 },
  thumb: { width: 56, height: 56, borderRadius: radii.md, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  totals: { gap: 4, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10 },
});
