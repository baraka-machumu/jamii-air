// A seller's shop (App Flow §16.9 step 5, §16.10; Kidili K6b), from the shop card on their profile
// or a product page: the shop (name, category and region, the delivery fee per order, pick-up) with
// Message, then their products on sale, two to a row. Not a seller, a shop Kidili suspended, or a
// block: "This shop isn't available".
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/errors';
import { type Shop, useShop, useShopProducts } from '@/api/shops';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { ProductCard } from '@/components/shops/ProductCard';
import { Verified } from '@/components/rooms/Verified';
import { formatTzs } from '@/i18n/format';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

export default function ShopScreen() {
  const { sellerId } = useLocalSearchParams<{ sellerId: string }>();
  const { t } = useTranslation();
  const shop = useShop(sellerId);

  if (!shop.data) {
    return (
      <Screen edges={['top', 'bottom']}>
        <Header title={t('shops.shop')} />
        <View style={styles.center}>
          {shop.isPending ? <Spinner /> : shop.isError ? (
            <>
              <Text muted style={styles.textCenter}>{errorMessage(shop.error, t)}</Text>
              <Button kind="secondary" label={t('common.retry')} onPress={() => void shop.refetch()} />
            </>
          ) : <Text muted style={styles.textCenter}>{t('shops.shopGone')}</Text>}
        </View>
      </Screen>
    );
  }
  return <ShopPage shop={shop.data} />;
}

function ShopPage({ shop }: { shop: Shop }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, space } = useTheme();
  const products = useShopProducts({ sellerId: shop.sellerId });
  const items = products.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <Screen edges={['top', 'bottom']} padded={false}>
      <View style={{ paddingHorizontal: space.md }}><Header title={shop.shopName} /></View>
      <FlatList
        data={items.length % 2 ? [...items, null] : items}
        keyExtractor={(item) => item?.id ?? 'spacer'}
        numColumns={2}
        columnWrapperStyle={{ gap: 10 }}
        contentContainerStyle={{ paddingHorizontal: space.md, paddingBottom: space.lg, gap: 10 }}
        ListHeaderComponent={
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, gap: space.sm, marginBottom: space.xs }]}>
            <View style={styles.row}>
              <Avatar uri={shop.avatarUrl} name={shop.username} size={56} />
              <View style={styles.fill}>
                <View style={styles.row}>
                  <Text variant="title" numberOfLines={2} style={styles.shrink}>{shop.shopName}</Text>
                  {shop.isVerified ? <Verified size={16} /> : null}
                </View>
                <Text variant="caption" muted>{t(`sellers.categories.${shop.category}`)} · {shop.region}</Text>
                <Text variant="caption" muted>@{shop.username}</Text>
              </View>
            </View>
            <Text variant="caption">
              {shop.deliveryFeeTzs > 0 ? t('shops.deliveryFee', { fee: formatTzs(shop.deliveryFeeTzs) }) : t('shops.freeDelivery')}
              {shop.offersPickup ? ` · ${t('shops.pickupAvailable')}` : ''}
            </Text>
            {shop.isMine ? (
              <Button kind="secondary" label={t('sellers.myShop')} onPress={() => router.push('/my-shop')} />
            ) : (
              <Button kind="soft" label={t('chat.message')} testID="shop-message"
                onPress={() => router.push({ pathname: '/chat/[userId]', params: { userId: shop.sellerId } })} />
            )}
          </View>
        }
        renderItem={({ item }) => item ? (
          <ProductCard product={item} showShop={false}
            onPress={() => router.push({ pathname: '/product/[id]', params: { id: item.id } })} />
        ) : <View style={styles.fill} />}
        ListEmptyComponent={products.isPending ? <Spinner /> : products.isError ? (
          <Text muted style={styles.textCenter}>{errorMessage(products.error, t)}</Text>
        ) : <EmptyState doodle="shop" title={t('shops.shopEmptyTitle')} body={t('shops.shopEmptyBody')} fill={false} />}
        ListFooterComponent={products.isFetchingNextPage ? <ActivityIndicator style={{ margin: space.md }} color={colors.textMuted} /> : null}
        onEndReached={() => { if (products.hasNextPage && !products.isFetchingNextPage) void products.fetchNextPage(); }}
        onEndReachedThreshold={1}
        refreshControl={<RefreshControl refreshing={products.isRefetching && !products.isFetchingNextPage}
          onRefresh={() => void products.refetch()} tintColor={colors.textMuted} />}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 16, paddingBottom: 80 },
  textCenter: { textAlign: 'center' },
  card: { borderWidth: 1, borderRadius: radius.card, padding: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
