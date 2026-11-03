import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { nunito, squircle } from '@/theme/tokens';
import { Text } from './Text';

/** The same name always gets the same tone. */
function toneIndex(name: string, count: number): number {
  let hash = 0;
  for (const ch of name.toLowerCase()) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  return Math.abs(hash) % count;
}

/**
 * Squircle avatar (Baraza, Design Brief §16.3): a rounded square, Kidili's shape rather than a
 * circle. Without a photo, the first letter on a tone chosen by the name (§16.2).
 */
export function Avatar({ uri, name, size = 88 }: { uri?: string | null; name: string; size?: number }) {
  const { colors, avatarTones } = useTheme();
  const shape = { width: size, height: size, borderRadius: squircle(size) };
  if (uri) {
    return <Image source={{ uri }} style={[shape, { backgroundColor: colors.surfaceMuted }]} contentFit="cover" transition={150}
      accessibilityIgnoresInvertColors />;
  }
  const tone = avatarTones[toneIndex(name, avatarTones.length)]!;
  return (
    <View style={[shape, styles.initial, { backgroundColor: tone.bg }]}>
      <Text color={tone.fg} style={{ fontSize: size * 0.42, lineHeight: size * 0.52, fontFamily: nunito.black }}>
        {name.trim().charAt(0).toUpperCase() || '?'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({ initial: { alignItems: 'center', justifyContent: 'center' } });
