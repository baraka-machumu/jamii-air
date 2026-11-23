// A quantity stepper (App Flow §16.8 step 3): − n +; at 1 the minus becomes a bin when removing is
// allowed (the cart), and stops at 1 when it is not (the product page).
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { touchTarget } from '@/theme/tokens';
import { Icon } from '../Icon';
import { Text } from '../Text';

export function Stepper({ value, max, onChange, onRemove, disabled, label, testID }: {
  value: number;
  max: number;
  onChange: (value: number) => void;
  /** Shown as a bin at 1; without it the minus stops at 1. */
  onRemove?: () => void;
  disabled?: boolean;
  /** What is counted, for screen readers ("Kitenge dress, S"). */
  label: string;
  testID?: string;
}) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const bin = value <= 1 && !!onRemove;
  const canLess = !disabled && (bin || value > 1);
  const canMore = !disabled && value < max;
  const button = (icon: 'minus' | 'plus' | 'trash', a11y: string, onPress: () => void, enabled: boolean, id: string) => (
    <Pressable onPress={onPress} disabled={!enabled} accessibilityRole="button" accessibilityLabel={a11y}
      accessibilityState={{ disabled: !enabled }} hitSlop={4} testID={testID ? `${testID}-${id}` : undefined}
      style={({ pressed }) => [styles.button, { opacity: !enabled ? 0.35 : pressed ? 0.6 : 1 }]}>
      <Icon name={icon} size={18} color={icon === 'trash' ? colors.danger : colors.text} />
    </Pressable>
  );
  return (
    <View style={[styles.row, { borderColor: colors.border, borderRadius: radius.full }]}
      accessible={false}>
      {button(bin ? 'trash' : 'minus', bin ? t('cart.remove', { name: label }) : t('cart.less', { name: label }),
        () => (bin ? onRemove!() : onChange(value - 1)), canLess, bin ? 'remove' : 'less')}
      <Text variant="bodyStrong" style={styles.value} accessibilityLabel={t('cart.quantity', { count: value, name: label })}
        accessibilityLiveRegion="polite" testID={testID ? `${testID}-value` : undefined}>{value}</Text>
      {button('plus', t('cart.more', { name: label }), () => onChange(value + 1), canMore, 'more')}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, alignSelf: 'flex-start' },
  button: { minWidth: touchTarget, minHeight: touchTarget - 6, alignItems: 'center', justifyContent: 'center' },
  value: { minWidth: 24, textAlign: 'center' },
});
