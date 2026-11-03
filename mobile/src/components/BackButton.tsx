import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { squircle, touchTarget } from '@/theme/tokens';
import { Icon } from './Icon';

/** Back as a white squircle tile with a hairline (Baraza, Design Brief §16.3). */
export function BackButton({ onPress }: { onPress?: () => void }) {
  const router = useRouter();
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress ?? (() => router.back())} accessibilityRole="button" accessibilityLabel={t('common.back')}
      hitSlop={8} style={{
        width: touchTarget, height: touchTarget, borderRadius: squircle(touchTarget), borderWidth: 1,
        borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', marginRight: 4,
      }}>
      <Icon name="back" size={20} color={colors.text} />
    </Pressable>
  );
}
