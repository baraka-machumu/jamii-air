// The cart in the Shops header and on a product (App Flow §16.8 step 1): the cart icon with how many
// lines are in it; opens Cart.
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { useCart } from '@/api/orders';
import { useTheme } from '@/theme/ThemeProvider';
import { maxFontScale, touchTarget } from '@/theme/tokens';
import { Icon } from '../Icon';
import { Text } from '../Text';

export function CartButton() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const count = useCart().data?.lineCount ?? 0;
  return (
    <Pressable onPress={() => router.push('/cart')} accessibilityRole="button" hitSlop={8} testID="cart-button"
      accessibilityLabel={count > 0 ? t('cart.openCount', { count }) : t('cart.title')}
      style={({ pressed }) => [styles.button, { opacity: pressed ? 0.7 : 1 }]}>
      <Icon name="cart" color={colors.text} />
      {count > 0 ? (
        <View style={[styles.badge, { backgroundColor: colors.primary }]} pointerEvents="none">
          <Text variant="caption" color={colors.onPrimary} maxFontSizeMultiplier={maxFontScale.compact} style={styles.count}>
            {count > 99 ? '99+' : count}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minWidth: touchTarget, minHeight: touchTarget, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 4, right: 0, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  count: { fontSize: 11, lineHeight: 14, fontWeight: '700' },
});
