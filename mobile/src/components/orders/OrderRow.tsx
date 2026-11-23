// One order in a list (My orders, My shop → Orders): the first item's photo, #number and the shop
// (or, for the seller, the buyer), what was bought, the total and the state, with a flag such as
// Refund owed underneath.
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import type { OrderCard } from '@/api/orders';
import { formatTzs } from '@/i18n/format';
import { formatDay } from '@/i18n/time';
import { useTheme } from '@/theme/ThemeProvider';
import { radius as radii } from '@/theme/tokens';
import { Icon } from '../Icon';
import { Text } from '../Text';
import { statusColor } from './status';

export function OrderRow({ order, seller, onPress }: { order: OrderCard; seller?: boolean; onPress: () => void }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const who = seller ? (order.buyer ? `@${order.buyer.username}` : '') : order.shop?.shopName ?? '';
  const first = order.firstItem;
  const what = first
    ? order.itemCount > 1 ? t('orders.itemsAndMore', { name: first.name, count: order.itemCount - 1 }) : first.name
    : t('orders.items', { count: order.itemCount });
  const status = t(`orders.status.${order.status}`);
  const flags = order.flags.map((f) => t(`orders.flag.${f}`));
  return (
    <Pressable onPress={onPress} accessibilityRole="button" testID={`order-${order.id}`}
      accessibilityLabel={[t('orders.number', { number: order.number }), who, what, formatTzs(order.totalTzs), status, ...flags].filter(Boolean).join(', ')}
      style={({ pressed }) => [styles.row, { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.8 : 1 }]}>
      <View style={[styles.thumb, { backgroundColor: colors.surfaceMuted }]}>
        {first?.cover?.thumbUrl ? (
          <Image source={{ uri: first.cover.thumbUrl }} placeholder={first.cover.blurhash ? { blurhash: first.cover.blurhash } : undefined}
            style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
        ) : <Icon name="box" size={22} color={colors.textMuted} />}
      </View>
      <View style={styles.fill}>
        <View style={styles.top}>
          <Text variant="bodyStrong" numberOfLines={1} style={styles.fill}>{t('orders.number', { number: order.number })} · {who}</Text>
          <Text variant="caption" muted>{formatDay(order.createdAt, i18n.language)}</Text>
        </View>
        <Text variant="caption" numberOfLines={1}>{what} · {formatTzs(order.totalTzs)}</Text>
        <Text variant="caption" color={statusColor(order.status, colors)} numberOfLines={1}>
          {status}{flags.length ? ` · ${flags.join(' · ')}` : ''}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: radii.lg, padding: 10 },
  thumb: { width: 56, height: 56, borderRadius: radii.md, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
