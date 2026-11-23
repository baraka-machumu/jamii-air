// A product (App Flow §16.8 step 2; BR-SH-05, Kidili K6b): the photos to swipe through (a count over
// them), the name and price, the options with what is left of each, the shop (with Message), the one
// delivery fee per order and pick-up, and the description; how many, then **Add to cart** and
// **Buy now**, which adds it and opens that shop's checkout (K6 P3.1). Out of stock everywhere:
// "Out of stock". The cart, with its count, is in the header. ⋯ → Report product. The seller sees
// their own product with Kidili's reason when it was hidden, a paused or suspended notice, photos
// still being processed, and ⋯ / buttons to edit, pause or resume, and delete.
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, FlatList, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { ApiError, errorMessage } from '@/api/errors';
import { MAX_QUANTITY, quantityInCart, setCartItem, useCart } from '@/api/orders';
import { deleteProduct, type Product, setProductPaused, useProduct } from '@/api/shops';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { Header } from '@/components/Header';
import { Icon } from '@/components/Icon';
import { Screen } from '@/components/Screen';
import { type SheetAction, showActions } from '@/components/Sheet';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { showToast } from '@/components/Toast';
import { CartButton } from '@/components/orders/CartButton';
import { Stepper } from '@/components/orders/Stepper';
import { Verified } from '@/components/rooms/Verified';
import { formatTzs } from '@/i18n/format';
import { openReport } from '@/safety/report';
import { useTheme } from '@/theme/ThemeProvider';
import { maxFontScale, radius, touchTarget } from '@/theme/tokens';

export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const product = useProduct(id);

  if (!product.data) {
    const gone = product.error instanceof ApiError && product.error.status === 404;
    return (
      <Screen edges={['top', 'bottom']}>
        <Header title={t('shops.product')} />
        <View style={styles.center}>
          {product.isError ? (
            <>
              <Text muted style={styles.textCenter}>{gone ? t('shops.productGone') : errorMessage(product.error, t)}</Text>
              {!gone && <Button kind="secondary" label={t('common.retry')} onPress={() => void product.refetch()} />}
            </>
          ) : <Spinner />}
        </View>
      </Screen>
    );
  }

  return (
    <Screen edges={['top', 'bottom']} padded={false}>
      <ProductPage product={product.data} />
    </Screen>
  );
}

function ProductPage({ product }: { product: Product }) {
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, space } = useTheme();
  const [option, setOption] = useState<string | null>(() => product.options.find((o) => o.stock > 0)?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState<'add' | 'buy' | null>(null);
  const cart = useCart(!product.isMine);
  const named = product.options.filter((o) => o.label);
  const inStock = product.options.some((o) => o.stock > 0);
  const chosen = product.options.find((o) => o.id === option) ?? (named.length === 0 ? product.options[0] : undefined);

  const run = async (work: () => Promise<void>, done: string) => {
    setBusy(true);
    try {
      await work();
      showToast(done);
    } catch (e) {
      Alert.alert(t('shops.actionFailed'), errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  };
  const edit = () => router.push({ pathname: '/product/edit', params: { id: product.id } });
  const togglePause = () => void run(() => setProductPaused(queryClient, product.id, product.status === 'ACTIVE'),
    product.status === 'ACTIVE' ? t('shops.paused') : t('shops.resumed'));
  const remove = () => Alert.alert(t('shops.deleteTitle'), t('shops.deleteBody'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('shops.delete'), style: 'destructive', onPress: () => void run(async () => {
      await deleteProduct(queryClient, product.id);
      router.back();
    }, t('shops.deleted')) },
  ]);
  const message = () => router.push({ pathname: '/chat/[userId]', params: { userId: product.seller.id } });
  const most = Math.max(1, Math.min(chosen?.stock ?? 1, MAX_QUANTITY));
  const count = Math.min(quantity, most);

  /** Add to cart puts `quantity` more in; Buy now makes sure it is there, then opens the shop's checkout. */
  const addToCart = async (buy: boolean) => {
    if (!chosen || adding) return;
    setAdding(buy ? 'buy' : 'add');
    try {
      const have = quantityInCart(cart.data, chosen.id);
      const want = Math.min(buy ? Math.max(have, count) : have + count, chosen.stock, MAX_QUANTITY);
      if (want !== have) await setCartItem(queryClient, chosen.id, want);
      if (buy) router.push({ pathname: '/checkout/[sellerId]', params: { sellerId: product.seller.id } });
      else showToast(want > have ? t('cart.added') : t('cart.allInCart'));
    } catch (e) {
      Alert.alert(t('shops.actionFailed'), errorMessage(e, t));
    } finally {
      setAdding(null);
    }
  };

  const menu = () => {
    const actions: SheetAction[] = product.isMine ? [
      { label: t('shops.edit'), onPress: edit },
      { label: product.status === 'ACTIVE' ? t('shops.pause') : t('shops.resume'), onPress: togglePause },
      { label: t('shops.delete'), destructive: true, onPress: remove },
    ] : [
      { label: t('shops.report'), destructive: true, onPress: () => openReport({
        type: 'PRODUCT', id: product.id,
        user: { id: product.seller.id, username: product.seller.username },
      }) },
    ];
    showActions(actions, { cancel: t('common.cancel') });
  };

  return (
    <>
      <View style={{ paddingHorizontal: space.md }}>
        <Header title={product.seller.shopName} right={
          <View style={styles.headerRight}>
          {product.isMine ? null : <CartButton />}
          <Pressable onPress={menu} accessibilityRole="button" accessibilityLabel={t('feed.moreOptions')} hitSlop={8}
            style={styles.more} testID="product-menu">
            <Icon name="more" color={colors.text} />
          </Pressable>
          </View>
        } />
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: space.lg, gap: space.md }}>
        <Photos product={product} />
        <View style={{ paddingHorizontal: space.md, gap: space.md }}>
          {product.isMine ? <SellerNotices product={product} /> : null}

          <View style={{ gap: space.xxs }}>
            <Text variant="heading" accessibilityRole="header">{product.name}</Text>
            <Text variant="title" color={colors.primary}>{formatTzs(product.priceTzs)}</Text>
            <Text variant="caption" muted>{t(`sellers.categories.${product.category}`)}</Text>
          </View>

          {named.length > 0 ? (
            <View style={{ gap: space.xs }}>
              <Text variant="caption" muted>{t('shops.chooseOption')}</Text>
              <View accessibilityRole="radiogroup" accessibilityLabel={t('shops.chooseOption')} style={styles.chips}>
                {named.map((o) => {
                  const on = o.id === option;
                  const out = o.stock <= 0;
                  return (
                    <Pressable key={o.id} onPress={() => setOption(o.id)} disabled={out} accessibilityRole="radio"
                      accessibilityState={{ checked: on, disabled: out }}
                      accessibilityLabel={out ? `${o.label}, ${t('shops.outOfStock')}` : o.label!} testID={`product-option-${o.label}`}
                      style={[styles.chip, {
                        backgroundColor: on ? colors.primary : colors.surface, borderColor: on ? colors.primary : colors.border,
                        opacity: out ? 0.45 : 1,
                      }]}>
                      <Text variant="chip" color={on ? colors.onPrimary : colors.text} maxFontSizeMultiplier={maxFontScale.compact}
                        style={out ? styles.struck : undefined}>{o.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}
          {chosen ? (
            <Text variant="caption" muted accessibilityLiveRegion="polite">
              {chosen.stock > 0 ? t('shops.left', { count: chosen.stock }) : t('shops.outOfStock')}
            </Text>
          ) : null}

          <Pressable onPress={() => router.push({ pathname: '/u/[username]', params: { username: product.seller.username } })}
            accessibilityRole="button" accessibilityLabel={t('shops.seller', { shop: product.seller.shopName, username: product.seller.username })}
            style={({ pressed }) => [styles.shop, { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.8 : 1 }]}>
            <Avatar uri={product.seller.avatarUrl} name={product.seller.username} size={44} />
            <View style={styles.fill}>
              <View style={styles.nameRow}>
                <Text variant="bodyStrong" numberOfLines={1} style={styles.shrink}>{product.seller.shopName}</Text>
                {product.seller.isVerified ? <Verified size={14} /> : null}
              </View>
              <Text variant="caption" muted numberOfLines={1}>@{product.seller.username} · {product.seller.region}</Text>
            </View>
            {product.isMine ? null : (
              <Button kind="soft" label={t('chat.message')} onPress={message} style={styles.messageButton} testID="product-message" />
            )}
          </Pressable>

          <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.border, gap: space.xs }]}>
            <View style={styles.line}>
              <Icon name="bag" size={18} color={colors.textMuted} />
              <Text style={styles.fill}>
                {product.seller.deliveryFeeTzs > 0
                  ? t('shops.deliveryFee', { fee: formatTzs(product.seller.deliveryFeeTzs) })
                  : t('shops.freeDelivery')}
              </Text>
            </View>
            {product.pickupAvailable ? (
              <View style={styles.line}>
                <Icon name="check" size={18} color={colors.success} />
                <Text style={styles.fill}>{t('shops.pickupAvailable')}</Text>
              </View>
            ) : null}
          </View>

          {product.description ? (
            <View style={{ gap: space.xxs }}>
              <Text variant="title" accessibilityRole="header">{t('shops.description')}</Text>
              <Text selectable>{product.description}</Text>
            </View>
          ) : null}

          {product.isMine ? (
            <View style={[styles.buttons, { gap: space.xs }]}>
              <Button label={t('shops.edit')} onPress={edit} style={styles.fill} testID="product-edit" />
              <Button kind="secondary" label={product.status === 'ACTIVE' ? t('shops.pause') : t('shops.resume')}
                onPress={togglePause} loading={busy} style={styles.fill} testID="product-pause" />
            </View>
          ) : inStock && chosen && chosen.stock > 0 ? (
            <View style={{ gap: space.sm }}>
              <View style={styles.line}>
                <Text variant="bodyStrong" style={styles.fill}>{t('cart.howMany')}</Text>
                <Stepper value={count} max={most} onChange={setQuantity} label={product.name} testID="product-quantity" />
              </View>
              <View style={[styles.buttons, { gap: space.xs }]}>
                <Button kind="secondary" label={t('cart.add')} onPress={() => void addToCart(false)} loading={adding === 'add'}
                  disabled={!!adding} style={styles.fill} testID="product-add" />
                <Button label={t('cart.buyNow')} onPress={() => void addToCart(true)} loading={adding === 'buy'}
                  disabled={!!adding} style={styles.fill} testID="product-buy" />
              </View>
            </View>
          ) : inStock ? (
            <Text muted style={styles.textCenter}>{t('cart.chooseOption')}</Text>
          ) : (
            <Button kind="secondary" label={t('shops.outOfStock')} disabled onPress={() => undefined} testID="product-out" />
          )}
        </View>
      </ScrollView>
    </>
  );
}

/** What only the seller needs to know about their own product. */
function SellerNotices({ product }: { product: Product }) {
  const { t } = useTranslation();
  const { colors, space } = useTheme();
  const processing = product.photos.filter((p) => p.status !== 'READY' && p.status !== 'FAILED').length;
  const failed = product.photos.filter((p) => p.status === 'FAILED').length;
  const notices: { key: string; title: string; body?: string; danger?: boolean }[] = [];
  if (product.hiddenReason) notices.push({ key: 'hidden', title: t('shops.hiddenTitle'), body: t('shops.hiddenReason', { reason: product.hiddenReason }), danger: true });
  if (product.shopSuspended) notices.push({ key: 'suspended', title: t('sellers.suspendedTitle'), body: t('shops.suspendedBody'), danger: true });
  if (product.status === 'PAUSED') notices.push({ key: 'paused', title: t('shops.pausedTitle'), body: t('shops.pausedBody') });
  if (processing > 0) notices.push({ key: 'processing', title: t('shops.photosProcessing', { count: processing }) });
  if (failed > 0) notices.push({ key: 'failed', title: t('shops.photosFailed', { count: failed }), danger: true });
  if (notices.length === 0) return null;
  return (
    <View style={{ gap: space.xs }}>
      {notices.map((n) => (
        <View key={n.key} accessibilityRole={n.danger ? 'alert' : undefined}
          style={[styles.box, { borderColor: n.danger ? colors.danger : colors.border, backgroundColor: colors.surface, gap: 2 }]}>
          <Text variant="bodyStrong" color={n.danger ? colors.danger : colors.text}>{n.title}</Text>
          {n.body ? <Text muted>{n.body}</Text> : null}
        </View>
      ))}
    </View>
  );
}

/** The photos, one page each, with "2 / 5" over them; a placeholder while none is ready. */
function Photos({ product }: { product: Product }) {
  const { t } = useTranslation();
  const { colors, space } = useTheme();
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const size = width - space.md * 2;
  const shown = product.photos.filter((p) => p.url);

  if (shown.length === 0) {
    return (
      <View style={[styles.photo, { width: size, height: size, marginHorizontal: space.md, backgroundColor: colors.surfaceMuted }]}
        accessible accessibilityLabel={t('shops.photosNotReady')}>
        <Icon name="image" size={32} color={colors.textMuted} />
        <Text variant="caption" muted>{t('shops.photosNotReady')}</Text>
      </View>
    );
  }
  return (
    <View>
      <FlatList
        data={shown}
        keyExtractor={(p) => p.id}
        horizontal
        pagingEnabled
        snapToInterval={size + space.xs}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: space.md, gap: space.xs }}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / (size + space.xs)))}
        renderItem={({ item, index: i }) => (
          <Image source={{ uri: item.url! }} placeholder={item.blurhash ? { blurhash: item.blurhash } : undefined}
            style={[styles.photo, { width: size, height: size, backgroundColor: colors.surfaceMuted }]} contentFit="cover"
            transition={150} accessibilityLabel={t('shops.photoOf', { n: i + 1, count: shown.length, name: product.name })}
            accessibilityIgnoresInvertColors />
        )}
      />
      {shown.length > 1 ? (
        <View style={[styles.counter, { right: space.md + 10, backgroundColor: colors.surface }]} pointerEvents="none">
          <Text variant="caption" maxFontSizeMultiplier={maxFontScale.compact}>{index + 1} / {shown.length}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 16, paddingBottom: 80 },
  textCenter: { textAlign: 'center' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  more: { minWidth: touchTarget, minHeight: touchTarget, alignItems: 'flex-end', justifyContent: 'center' },
  photo: { borderRadius: radius.card, alignItems: 'center', justifyContent: 'center', gap: 6, overflow: 'hidden' },
  counter: { position: 'absolute', top: 10, borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 3 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 17, borderWidth: 1, paddingHorizontal: 14, minHeight: touchTarget - 8, justifyContent: 'center' },
  struck: { textDecorationLine: 'line-through' },
  shop: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: radius.lg, padding: 10 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  messageButton: { paddingHorizontal: 14 },
  box: { borderWidth: 1, borderRadius: radius.md, padding: 14 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  buttons: { flexDirection: 'row' },
});
