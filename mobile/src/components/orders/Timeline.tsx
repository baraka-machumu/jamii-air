// An order's timeline (App Flow §16.8 step 6): what happened, oldest first, with the time and, for a
// cancellation, a problem or a failed delivery, the words that came with it.
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import type { OrderEvent } from '@/api/orders';
import { formatDay, formatTime } from '@/i18n/time';
import { useTheme } from '@/theme/ThemeProvider';
import { Text } from '../Text';
import { eventKey } from './status';

export function Timeline({ events }: { events: OrderEvent[] }) {
  const { t, i18n } = useTranslation();
  const { colors, space } = useTheme();
  const shown = events.flatMap((e) => {
    const key = eventKey(e);
    return key ? [{ ...e, text: t(key) }] : [];
  });
  if (shown.length === 0) return null;
  return (
    <View style={{ gap: space.xs }} testID="order-timeline">
      {shown.map((e, i) => (
        <View key={e.seq} style={styles.row} accessible
          accessibilityLabel={`${e.text}, ${formatDay(e.at, i18n.language)} ${formatTime(e.at, i18n.language)}${e.note ? `. ${e.note}` : ''}`}>
          <View style={styles.rail}>
            <View style={[styles.dot, { backgroundColor: i === shown.length - 1 ? colors.primary : colors.border }]} />
            {i < shown.length - 1 ? <View style={[styles.line, { backgroundColor: colors.border }]} /> : null}
          </View>
          <View style={[styles.fill, { paddingBottom: space.xs }]}>
            <Text variant={i === shown.length - 1 ? 'bodyStrong' : 'body'}>{e.text}</Text>
            <Text variant="caption" muted>{formatDay(e.at, i18n.language)} · {formatTime(e.at, i18n.language)}</Text>
            {e.note ? <Text variant="caption" muted>{e.note}</Text> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', gap: 12 },
  rail: { width: 12, alignItems: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: 6 },
  line: { width: 2, flex: 1, marginTop: 2 },
});
