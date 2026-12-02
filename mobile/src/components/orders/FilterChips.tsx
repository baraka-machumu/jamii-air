// A row of filter chips, one selected (My shop → Transactions and Sales summary), as Orders and
// Payments draw theirs: scrolls sideways when the words are long.
import { Pressable, ScrollView, StyleSheet } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { maxFontScale, touchTarget } from '@/theme/tokens';
import { Text } from '../Text';

export function FilterChips<K extends string>({ options, value, onChange, testID }: {
  options: { key: K; label: string }[];
  value: K | null;
  onChange: (key: K) => void;
  testID: string;
}) {
  const { colors, space } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroll}
      contentContainerStyle={[styles.chips, { paddingBottom: space.sm }]} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable key={o.key} onPress={() => onChange(o.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}
            testID={`${testID}-${o.key}`}
            style={[styles.chip, { backgroundColor: on ? colors.primary : colors.surface, borderColor: on ? colors.primary : colors.border }]}>
            <Text variant="chip" color={on ? colors.onPrimary : colors.text} maxFontSizeMultiplier={maxFontScale.compact}>{o.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0 },
  chips: { gap: 8 },
  chip: { borderRadius: 17, borderWidth: 1, paddingHorizontal: 14, minHeight: touchTarget - 8, justifyContent: 'center' },
});
