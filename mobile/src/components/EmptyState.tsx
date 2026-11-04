// An empty screen in Kidili's voice (Design Brief §16.14): a hand-drawn doodle, a short line said
// the way a person would say it, a sentence on what to do, and the action when there is one. Text is
// held to a readable measure, and the block sits a little above the middle, where the eye expects it.
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { maxFontScale } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from './Button';
import { Doodle, type DoodleName, type DoodleTone } from './Doodle';
import { Text } from './Text';

export function EmptyState({ doodle, tone, title, body, action, secondary, fill = true, style }: {
  doodle: DoodleName;
  tone?: DoodleTone;
  title: string;
  body?: string;
  action?: { label: string; onPress: () => void };
  secondary?: { label: string; onPress: () => void };
  /** Take the screen's free space and sit a little above its middle; false under a header in a list. */
  fill?: boolean;
  style?: ViewStyle;
}) {
  const { space } = useTheme();
  return (
    <View style={[styles.root, { padding: space.lg }, fill && styles.fill, style]}>
      <Doodle name={doodle} tone={tone} />
      <View style={styles.words}>
        <Text variant="title" accessibilityRole="header" maxFontSizeMultiplier={maxFontScale.text} style={styles.center}>{title}</Text>
        {body ? <Text muted style={styles.center}>{body}</Text> : null}
      </View>
      {action || secondary ? (
        <View style={[styles.buttons, { marginTop: space.xs }]}>
          {action ? <Button label={action.label} onPress={action.onPress} /> : null}
          {secondary ? <Button kind="tertiary" label={secondary.label} onPress={secondary.onPress} /> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', justifyContent: 'center', gap: 14 },
  fill: { flexGrow: 1, paddingBottom: 64 },
  words: { maxWidth: 300, gap: 6 },
  center: { textAlign: 'center' },
  buttons: { maxWidth: 320, width: '100%', alignSelf: 'center', gap: 4 },
});
