// A product in Shops and on a seller's shop page (App Flow §16.8 step 1), in Baraza: a squarish photo
// with rounded corners (blurhash until it loads), the name on two lines, the price in terracotta, and
// the shop under it. "Out of stock" sits over the photo when nothing is left. Two to a row.
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import type { ShopProduct } from '@/api/shops';
import { formatTzs } from '@/i18n/format';
import { useTheme } from '@/theme/ThemeProvider';
import { maxFontScale, radius } from '@/theme/tokens';
import { Text } from '../Text';

export function ProductCard({ product, onPress, showShop = true }: { product: ShopProduct; onPress: () => void; showShop?: boolean }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const price = formatTzs(product.priceTzs);
  const label = [product.name, price, showShop ? product.shopName : null, product.inStock ? null : t('shops.outOfStock')]
    .filter(Boolean).join(', ');
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} testID={`product-${product.id}`}
      style={({ pressed }) => [styles.card, { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.85 : 1 }]}>
      <View style={[styles.photo, { backgroundColor: colors.surfaceMuted }]}>
        <Image source={product.cover.url ? { uri: product.cover.url } : undefined}
          placeholder={product.cover.blurhash ? { blurhash: product.cover.blurhash } : undefined}
          style={StyleSheet.absoluteFill} contentFit="cover" transition={150} accessibilityIgnoresInvertColors />
        {product.inStock ? null : (
          <View style={[styles.badge, { backgroundColor: colors.surface }]}>
            <Text variant="caption" maxFontSizeMultiplier={maxFontScale.compact}>{t('shops.outOfStock')}</Text>
          </View>
        )}
      </View>
      <View style={styles.words}>
        <Text variant="bodyStrong" numberOfLines={2}>{product.name}</Text>
        <Text variant="bodyStrong" color={colors.primary} numberOfLines={1}>{price}</Text>
        {showShop ? <Text variant="caption" muted numberOfLines={1}>{product.shopName}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, borderWidth: 1, borderRadius: radius.lg, overflow: 'hidden' },
  photo: { aspectRatio: 1, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, overflow: 'hidden' },
  badge: { position: 'absolute', left: 8, bottom: 8, borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 3 },
  words: { padding: 10, gap: 2 },
});
