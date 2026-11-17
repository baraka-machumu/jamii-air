// The category pills over Shops (App Flow §16.8 step 1): All, then each shop category, one line that
// scrolls sideways. The chosen one is filled in terracotta, as Baraza's pills are.
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet } from 'react-native';
import { SHOP_CATEGORIES, type ShopCategory } from '@/api/sellers';
import { useTheme } from '@/theme/ThemeProvider';
import { maxFontScale, touchTarget } from '@/theme/tokens';
import { Text } from '../Text';

export function CategoryChips({ value, onChange }: { value: ShopCategory | null; onChange: (value: ShopCategory | null) => void }) {
  const { t } = useTranslation();
  const { colors, space } = useTheme();
  const options: (ShopCategory | null)[] = [null, ...SHOP_CATEGORIES];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="radiogroup"
      accessibilityLabel={t('shops.categories')} contentContainerStyle={[styles.row, { paddingHorizontal: space.md }]}>
      {options.map((option) => {
        const on = value === option;
        const name = option ? t(`sellers.categories.${option}`) : t('shops.all');
        return (
          <Pressable key={option ?? 'all'} onPress={() => onChange(option)} accessibilityRole="radio" accessibilityState={{ checked: on }}
            accessibilityLabel={name} testID={`shops-category-${option ?? 'ALL'}`} hitSlop={{ top: 5, bottom: 5 }}
            style={[styles.chip, { backgroundColor: on ? colors.primary : colors.surface, borderColor: on ? colors.primary : colors.border }]}>
            <Text variant="chip" color={on ? colors.onPrimary : colors.text} maxFontSizeMultiplier={maxFontScale.compact}>{name}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: 8, alignItems: 'center' },
  chip: { borderRadius: 17, borderWidth: 1, paddingHorizontal: 14, minHeight: touchTarget - 10, justifyContent: 'center' },
});
