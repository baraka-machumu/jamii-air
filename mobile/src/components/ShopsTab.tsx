// Home · Shops (App Flow §16.8 step 1; BR-SH-01, Kidili K6b), in Baraza: a search field for products
// and shops, the category pills, then the products on sale from sellers Kidili approved, newest
// first, two to a row (src/components/shops/ProductCard.tsx). More load near the end; pull to
// refresh. A product opens its page. Empty: a drawing and a line; a search with nothing says so.
// The cart, with how many lines it holds, sits beside the search field (K6 P3.1).
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/errors';
import type { ShopCategory } from '@/api/sellers';
import { useShopProducts } from '@/api/shops';
import { useDebounced } from '@/people/useDebounced';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from './Button';
import { EmptyState } from './EmptyState';
import { SearchField } from './SearchField';
import { Spinner } from './Spinner';
import { Text } from './Text';
import { CartButton } from './orders/CartButton';
import { CategoryChips } from './shops/CategoryChips';
import { ProductCard } from './shops/ProductCard';

export function ShopsTab() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, space } = useTheme();
  const [text, setText] = useState('');
  const [category, setCategory] = useState<ShopCategory | null>(null);
  const q = useDebounced(text.trim());
  const products = useShopProducts({ category, q });
  const items = products.data?.pages.flatMap((page) => page.items) ?? [];

  let empty;
  if (products.isPending) {
    empty = <Spinner style={{ marginTop: space.xl }} />;
  } else if (products.isError) {
    empty = (
      <View style={[styles.center, { padding: space.md, gap: space.sm }]}>
        <Text muted style={styles.textCenter}>{errorMessage(products.error, t)}</Text>
        <Button kind="secondary" label={t('common.retry')} onPress={() => void products.refetch()} />
      </View>
    );
  } else if (q || category) {
    empty = <EmptyState doodle="shop" title={t('shops.noMatchTitle')} body={t('shops.noMatchBody')} fill={false} />;
  } else {
    empty = <EmptyState doodle="shop" title={t('shops.emptyTitle')} body={t('shops.emptyBody')} fill={false} />;
  }

  return (
    <FlatList
      testID="shops-tab"
      data={items.length % 2 ? [...items, null] : items /* a spacer keeps a lone last card half wide */}
      keyExtractor={(item) => item?.id ?? 'spacer'}
      numColumns={2}
      columnWrapperStyle={{ gap: 10 }}
      contentContainerStyle={{ paddingHorizontal: space.md, paddingBottom: 120, gap: 10 }}
      ListHeaderComponent={
        <View style={{ gap: space.sm, marginHorizontal: -space.md, paddingBottom: space.xs }}>
          <View style={[styles.searchRow, { paddingHorizontal: space.md }]}>
            <View style={styles.fill}>
              <SearchField value={text} onChangeText={setText} placeholder={t('shops.search')} accessibilityLabel={t('shops.search')}
                returnKeyType="search" testID="shops-search" />
            </View>
            <CartButton />
          </View>
          <CategoryChips value={category} onChange={setCategory} />
        </View>
      }
      renderItem={({ item }) => item ? (
        <ProductCard product={item} onPress={() => router.push({ pathname: '/product/[id]', params: { id: item.id } })} />
      ) : <View style={styles.spacer} />}
      ListEmptyComponent={empty}
      ListFooterComponent={products.isFetchingNextPage ? <ActivityIndicator style={{ margin: space.md }} color={colors.textMuted} /> : null}
      onEndReached={() => { if (products.hasNextPage && !products.isFetchingNextPage) void products.fetchNextPage(); }}
      onEndReachedThreshold={1}
      refreshControl={<RefreshControl refreshing={products.isRefetching && !products.isFetchingNextPage}
        onRefresh={() => void products.refetch()} tintColor={colors.textMuted} />}
      keyboardShouldPersistTaps="handled"
    />
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center' },
  fill: { flex: 1 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  spacer: { flex: 1 },
  textCenter: { textAlign: 'center' },
});
