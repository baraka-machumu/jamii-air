// Ticks on your own message (BR-CH-03): one grey tick once the server has it, two grey once it
// reached their phone, two purple once they read it. Message ids are UUIDv7, so "up to" compares
// as text. The other person's marks are null until they accepted the chat (BR-CH-04): one tick.
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from '../Icon';

export type TickState = 'sent' | 'delivered' | 'read';

export function tickState(messageId: string, readUpTo: string | null | undefined, deliveredUpTo: string | null | undefined): TickState {
  if (readUpTo && readUpTo >= messageId) return 'read';
  if (deliveredUpTo && deliveredUpTo >= messageId) return 'delivered';
  return 'sent';
}

export function Ticks({ messageId, readUpTo, deliveredUpTo, onDark = false }: {
  messageId: string; readUpTo?: string | null; deliveredUpTo?: string | null; onDark?: boolean;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const state = tickState(messageId, readUpTo, deliveredUpTo);
  const color = state === 'read' ? (onDark ? colors.onBrand : colors.brand) : onDark ? colors.onBrand : colors.textMuted;
  return (
    <View accessible accessibilityLabel={t(`chat.tick.${state}`)} testID={`tick-${state}`}
      style={{ opacity: onDark && state !== 'read' ? 0.75 : 1 }}>
      <Icon name={state === 'sent' ? 'check' : 'checks'} size={16} color={color} strokeWidth={2.2} testID={`tick-icon-${state === 'sent' ? 'check' : 'checks'}`} />
    </View>
  );
}
