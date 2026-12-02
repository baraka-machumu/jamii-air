// My shop (App Flow §16.9 steps 3–4; BR-SH-03/04, Q-K5, Kidili K6a), from Profile → the shop card
// or the menu. The shop as Kidili approved it; a suspension and its reason (BR-SH-03: the products
// are hidden, open orders go on); **Orders** and **Delivery agents** (K6 P3.5); the one delivery
// fee per shop order and whether buyers may pick up; Getting paid — straight into the shop's Lipa
// account, no payouts, refunds are the seller's (D-23, D-22; P3.8); and Products (K6b): New
// product, then each of the seller's products with its photo, price and state — on sale, paused,
// hidden by Kidili, photos still being processed, out of stock — which opens its page.
// Someone who is not a seller is sent to Apply to sell.
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { type Href, Redirect, useRouter } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { errorMessage } from '@/api/errors';
import { useOrders } from '@/api/orders';
import { MAX_DELIVERY_FEE, type MyShop, updateShop, useMySeller } from '@/api/sellers';
import { type MyProduct, useMyProducts } from '@/api/shops';
import { Button } from '@/components/Button';
import { FormMessage } from '@/components/FormScreen';
import { Header } from '@/components/Header';
import { Icon, type IconName } from '@/components/Icon';
import { useAndroidKeyboardHeight } from '@/components/keyboard';
import { Screen } from '@/components/Screen';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { TextField } from '@/components/TextField';
import { showToast } from '@/components/Toast';
import { formatTzs } from '@/i18n/format';
import { useTheme } from '@/theme/ThemeProvider';
import { radius as radii } from '@/theme/tokens';

export default function MyShopScreen() {
  const { t } = useTranslation();
  const { space } = useTheme();
  const seller = useMySeller();

  if (seller.data && !seller.data.isSeller) return <Redirect href="/sell" />;

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={t('sellers.myShop')} />
      {seller.data?.shop ? <Shop shop={seller.data.shop} /> : seller.isError ? (
        <View style={[styles.center, { gap: space.sm }]}>
          <Text muted style={styles.textCenter}>{errorMessage(seller.error, t)}</Text>
          <Button kind="secondary" label={t('common.retry')} onPress={() => void seller.refetch()} />
        </View>
      ) : <Spinner style={styles.center} />}
    </Screen>
  );
}

function Shop({ shop }: { shop: MyShop }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { colors, space, radius } = useTheme();
  const keyboard = useAndroidKeyboardHeight();
  const [fee, setFee] = useState(String(shop.deliveryFeeTzs));
  const [pickup, setPickup] = useState(shop.offersPickup);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const feeValue = /^\d+$/.test(fee) ? Number(fee) : NaN;
  const feeError = Number.isInteger(feeValue) && feeValue <= MAX_DELIVERY_FEE ? undefined : t('sellers.feeError', { max: formatTzs(MAX_DELIVERY_FEE) });
  const changed = feeValue !== shop.deliveryFeeTzs || pickup !== shop.offersPickup;
  const card = { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.md };

  const save = async () => {
    if (feeError || !changed || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await updateShop(queryClient, {
        ...(feeValue !== shop.deliveryFeeTzs && { deliveryFeeTzs: feeValue }),
        ...(pickup !== shop.offersPickup && { offersPickup: pickup }),
      });
      showToast(t('sellers.saved'));
    } catch (e) {
      setError(errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={[styles.fill, { paddingBottom: keyboard }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.md, paddingBottom: space.lg }}>
        <View style={[styles.shop, card, { gap: space.sm }]}>
          <View style={[styles.tile, { backgroundColor: colors.primarySoft, borderRadius: radius.md }]}>
            <Icon name="bag" color={colors.primary} />
          </View>
          <View style={styles.fill}>
            <Text variant="title" numberOfLines={2}>{shop.shopName}</Text>
            <Text variant="caption" muted>{t(`sellers.categories.${shop.category}`)} · {shop.region}</Text>
          </View>
        </View>

        <View style={{ gap: space.xs }}>
          <ShopLink icon="box" label={t('shopOrders.title')} body={<OrdersToDo />} href="/shop-orders" testID="shop-orders" />
          <ShopLink icon="chart" label={t('shopSales.title')} body={t('shopSales.menuBody')} href={'/shop-sales' as Href} testID="shop-sales" />
          <ShopLink icon="tag" label={t('shopTransactions.title')} body={t('shopTransactions.menuBody')} href={'/shop-transactions' as Href}
            testID="shop-transactions" />
          <ShopLink icon="receipt" label={t('payments.receivedTitle')} body={t('payments.receivedMenuBody')} href="/shop-payments" testID="shop-payments" />
          <ShopLink icon="truck" label={t('agents.title')} body={t('agents.menuBody')} href="/shop-agents" testID="shop-agents" />
        </View>

        {shop.suspended ? (
          <View accessibilityRole="alert" style={[styles.box, { borderColor: colors.danger, borderRadius: radius.md, gap: space.xs }]}>
            <Text variant="bodyStrong" color={colors.danger}>{t('sellers.suspendedTitle')}</Text>
            <Text>{t('sellers.suspendedBody')}</Text>
            {shop.suspendedReason ? <Text muted>{t('sellers.suspendedReason', { reason: shop.suspendedReason })}</Text> : null}
          </View>
        ) : null}

        <View style={{ gap: space.sm }}>
          <Text variant="title" accessibilityRole="header">{t('sellers.delivery')}</Text>
          <TextField label={t('sellers.deliveryFee')} value={fee} onChangeText={(v) => setFee(v.replace(/\D/g, ''))}
            keyboardType="number-pad" maxLength={7} error={feeError}
            helper={feeError ? undefined : `${formatTzs(feeValue)} · ${t('sellers.deliveryFeeHelper')}`} testID="shop-fee" />
          <View style={styles.switchRow}>
            <View style={styles.fill}>
              <Text variant="bodyStrong">{t('sellers.pickup')}</Text>
              <Text variant="caption" muted>{pickup ? t('sellers.pickupOn') : t('sellers.pickupOff')}</Text>
            </View>
            <Switch value={pickup} onValueChange={setPickup} accessibilityLabel={t('sellers.pickup')} testID="shop-pickup" />
          </View>
          <FormMessage text={error} />
          <Button label={t('common.save')} onPress={() => void save()} loading={busy} disabled={!changed || !!feeError} testID="shop-save" />
        </View>

        <View style={{ gap: space.sm }}>
          <Text variant="title" accessibilityRole="header">{t('sellers.gettingPaid')}</Text>
          <View style={[styles.box, card, { gap: space.xs }]} testID="shop-getting-paid">
            <Text variant="bodyStrong">{t('sellers.gettingPaidLipa')}</Text>
            <Text variant="caption" muted>{t('sellers.gettingPaidBody')}</Text>
            <Text variant="caption" muted>{t('sellers.gettingPaidRefunds')}</Text>
          </View>
        </View>

        <Products suspended={shop.suspended} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** How many paid orders wait for the seller (the first page is enough to say "20+"). */
function OrdersToDo() {
  const { t } = useTranslation();
  const page = useOrders('seller', 'PAID,READY_FOR_PICKUP').data?.pages[0];
  if (!page) return <>{t('shopOrders.menuBody')}</>;
  const n = page.items.length;
  return <>{n === 0 ? t('shopOrders.noneToDo') : page.nextCursor ? t('shopOrders.toDoMany', { count: n }) : t('shopOrders.toDo', { count: n })}</>;
}

function ShopLink({ icon, label, body, href, testID }: { icon: IconName; label: string; body: ReactNode; href: Href; testID: string }) {
  const router = useRouter();
  const { colors, radius } = useTheme();
  return (
    <Pressable onPress={() => router.push(href)} accessibilityRole="button" accessibilityLabel={label} testID={testID}
      style={({ pressed }) => [styles.productRow, { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.8 : 1 }]}>
      <View style={[styles.linkTile, { backgroundColor: colors.primarySoft, borderRadius: radius.md }]}>
        <Icon name={icon} color={colors.primary} />
      </View>
      <View style={styles.fill}>
        <Text variant="bodyStrong">{label}</Text>
        <Text variant="caption" muted numberOfLines={1}>{body}</Text>
      </View>
      <View style={styles.chevron}><Icon name="back" size={18} color={colors.textMuted} /></View>
    </Pressable>
  );
}

/** My shop → Products (§16.9 step 3): New product, then every product but the deleted ones. */
function Products({ suspended }: { suspended: boolean }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { space } = useTheme();
  const products = useMyProducts();
  const items = products.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <View style={{ gap: space.sm }}>
      <View style={styles.switchRow}>
        <Text variant="title" accessibilityRole="header" style={styles.fill}>{t('shops.products')}</Text>
        <Button kind="soft" label={t('shops.newProduct')} onPress={() => router.push('/product/edit')} disabled={suspended}
          testID="shop-new-product" />
      </View>
      {products.isPending ? <Spinner /> : products.isError ? (
        <View style={{ gap: space.xs }}>
          <Text muted>{errorMessage(products.error, t)}</Text>
          <Button kind="secondary" label={t('common.retry')} onPress={() => void products.refetch()} />
        </View>
      ) : items.length === 0 ? (
        <Text muted>{t('shops.noProductsYet')}</Text>
      ) : (
        <View style={{ gap: space.xs }}>
          {items.map((p) => <ProductRow key={p.id} product={p} />)}
          {products.hasNextPage ? (
            <Button kind="secondary" label={t('shops.showMore')} loading={products.isFetchingNextPage}
              onPress={() => void products.fetchNextPage()} />
          ) : null}
        </View>
      )}
    </View>
  );
}

function ProductRow({ product }: { product: MyProduct }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const state = product.hiddenReason ? { text: t('shops.stateHidden'), color: colors.danger }
    : product.status === 'PAUSED' ? { text: t('shops.statePaused'), color: colors.textMuted }
    : !product.cover ? { text: t('shops.stateProcessing'), color: colors.textMuted }
    : product.stockTotal === 0 ? { text: t('shops.outOfStock'), color: colors.danger }
    : { text: t('shops.stateOnSale', { count: product.stockTotal }), color: colors.success };
  return (
    <Pressable onPress={() => router.push({ pathname: '/product/[id]', params: { id: product.id } })} accessibilityRole="button"
      accessibilityLabel={`${product.name}, ${formatTzs(product.priceTzs)}, ${state.text}`} testID={`my-product-${product.id}`}
      style={({ pressed }) => [styles.productRow, { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.8 : 1 }]}>
      <View style={[styles.productThumb, { backgroundColor: colors.surfaceMuted }]}>
        {product.cover?.thumbUrl ? (
          <Image source={{ uri: product.cover.thumbUrl }} placeholder={product.cover.blurhash ? { blurhash: product.cover.blurhash } : undefined}
            style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
        ) : <Icon name="image" size={20} color={colors.textMuted} />}
      </View>
      <View style={styles.fill}>
        <Text variant="bodyStrong" numberOfLines={1}>{product.name}</Text>
        <Text variant="caption" numberOfLines={1}>{formatTzs(product.priceTzs)}</Text>
        <Text variant="caption" color={state.color} numberOfLines={1}>{state.text}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, justifyContent: 'center' },
  textCenter: { textAlign: 'center' },
  shop: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, padding: 14 },
  tile: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  chevron: { transform: [{ rotate: '180deg' }] },
  linkTile: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  box: { borderWidth: 1, padding: 14 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  productRow: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: radii.lg, padding: 10 },
  productThumb: { width: 56, height: 56, borderRadius: radii.md, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
