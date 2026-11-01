// Segmented top tabs (Design Brief §15.4): a white pill bar with hairline dividers; the active tab
// is terracotta with a 2.5 px underline. Home's Posts · Stories · The Ocean · Shops use it. Over a
// video (`onMedia`, The Ocean) the bar goes and the tabs become white text, the active one bold and
// underlined in white, with a shadow so they read over a bright frame.
import { Fragment } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { maxFontScale, overlay, touchTarget } from '@/theme/tokens';
import { Text } from './Text';

export function TopTabs<T extends string>({ label, options, value, onChange, onMedia = false }: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  onMedia?: boolean;
}) {
  const { colors, radius } = useTheme();
  const active = onMedia ? overlay.onScrim : colors.primary;
  const idle = onMedia ? overlay.onScrim : colors.textMuted;
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label}
      style={[styles.bar, onMedia ? styles.barOnMedia : { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.lg - 2 }]}>
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <Fragment key={o.value}>
            {i > 0 && !onMedia && <View style={[styles.divider, { backgroundColor: colors.border }]} />}
            <Pressable onPress={() => onChange(o.value)} accessibilityRole="tab" accessibilityState={{ selected: on }}
              accessibilityLabel={o.label} testID={`home-${o.value}`} style={styles.tab}>
              <Text maxFontSizeMultiplier={maxFontScale.compact} numberOfLines={1} color={on ? active : idle}
                style={[styles.text, on && styles.textOn, onMedia && styles.textOnMedia, onMedia && !on && styles.textIdleOnMedia,
                  { borderBottomColor: on ? active : 'transparent' }]}>
                {o.label}
              </Text>
            </Pressable>
          </Fragment>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderWidth: 1, paddingHorizontal: 4, paddingVertical: 2 },
  barOnMedia: { borderWidth: 0, backgroundColor: 'transparent' },
  divider: { width: StyleSheet.hairlineWidth, marginVertical: 12 },
  tab: { flex: 1, minHeight: touchTarget, alignItems: 'center', justifyContent: 'flex-end' },
  text: { fontSize: 14, lineHeight: 18, fontWeight: '500', paddingBottom: 7, borderBottomWidth: 2.5 },
  textOn: { fontWeight: '700' },
  textOnMedia: { fontSize: 15, textShadowColor: 'rgba(0, 0, 0, 0.5)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
  textIdleOnMedia: { opacity: 0.85 },
});
