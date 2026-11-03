// Section pills (Baraza, Design Brief §16.4): Home's Posts · Stories · The Ocean · Shops and the
// profile's sections. The open one is a filled purple pill, the others white with a hairline. Over a
// video (`onMedia`, The Ocean) they are glass chips and the open one is white with ink text, so they
// read over a bright frame. They scroll sideways when the labels outgrow the screen (large fonts,
// Swahili).
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { maxFontScale, overlay, touchTarget } from '@/theme/tokens';
import { Text } from './Text';

export function TopTabs<T extends string>({ label, options, value, onChange, onMedia = false, testPrefix = 'home' }: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  onMedia?: boolean;
  testPrefix?: string;
}) {
  const { colors } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist" accessibilityLabel={label}
      contentContainerStyle={styles.row} keyboardShouldPersistTaps="handled">
      {options.map((o) => {
        const on = o.value === value;
        const pill = onMedia
          ? { backgroundColor: on ? overlay.onScrim : overlay.glass, borderColor: 'transparent' }
          : { backgroundColor: on ? colors.brand : colors.surface, borderColor: on ? colors.brand : colors.border };
        const ink = onMedia ? (on ? overlay.ocean : overlay.onScrim) : on ? colors.onBrand : colors.text;
        return (
          <Pressable key={o.value} onPress={() => onChange(o.value)} accessibilityRole="tab" accessibilityState={{ selected: on }}
            accessibilityLabel={o.label} testID={`${testPrefix}-${o.value}`} style={styles.hit}>
            <View style={[styles.pill, pill]}>
              <Text variant={on ? 'bodyStrong' : 'chip'} maxFontSizeMultiplier={maxFontScale.compact} numberOfLines={1} color={ink}
                style={styles.label}>
                {o.label}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  hit: { minHeight: touchTarget, justifyContent: 'center' },
  pill: { minHeight: 36, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, justifyContent: 'center' },
  label: { fontSize: 14, lineHeight: 18 },
});
