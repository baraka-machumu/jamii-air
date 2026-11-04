// The verified mark (BR-UD-11): a small teal check after a room's or an account's name. Only an
// admin gives it, in the portal; nobody can ask for it in the app.
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Icon } from '@/components/Icon';
import { useTheme } from '@/theme/ThemeProvider';

export function Verified({ size = 16 }: { size?: number }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View accessible accessibilityLabel={t('rooms.verified')} testID="verified"
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="check" size={size * 0.7} color="#FFFFFF" strokeWidth={3} />
    </View>
  );
}
