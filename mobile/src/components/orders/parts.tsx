// Pieces of the Order page (App Flow §16.8 step 6, §16.9 steps 3 and 6): a notice, the items with
// the totals, a person (shop, buyer or agent) with Message and Call, the delivery address with Open
// in maps, and a runner for the page's buttons (busy while it works, the API's refusal in an alert).
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/errors';
import type { Order } from '@/api/orders';
import { localPhone } from '@/api/sellers';
import { formatTzs } from '@/i18n/format';
import { useTheme } from '@/theme/ThemeProvider';
import { radius as radii } from '@/theme/tokens';
import { Avatar } from '../Avatar';
import { Button } from '../Button';
import { Icon } from '../Icon';
import { Text } from '../Text';
import { showToast } from '../Toast';

/** Runs one of the page's actions: `busy` names the one running; a refusal shows in an alert. */
export function useAction() {
  const { t } = useTranslation();
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (name: string, work: () => Promise<unknown>, done?: string) => {
    if (busy) return;
    setBusy(name);
    try {
      await work();
      if (done) showToast(done);
    } catch (e) {
      Alert.alert(t('shops.actionFailed'), errorMessage(e, t));
    } finally {
      setBusy(null);
    }
  };
  return { busy, run };
}

/** Asks first (a cancellation, I received it), then runs. */
export function confirm(title: string, body: string, yes: string, cancel: string, onYes: () => void, destructive = false): void {
  Alert.alert(title, body, [{ text: cancel, style: 'cancel' }, { text: yes, style: destructive ? 'destructive' : 'default', onPress: onYes }]);
}

export function Notice({ title, body, tone = 'info', testID }: { title: string; body?: string; tone?: 'info' | 'danger' | 'success'; testID?: string }) {
  const { colors, radius } = useTheme();
  const color = tone === 'danger' ? colors.danger : tone === 'success' ? colors.success : colors.text;
  return (
    <View accessibilityRole={tone === 'danger' ? 'alert' : undefined} testID={testID}
      style={[styles.box, { borderColor: tone === 'info' ? colors.border : color, backgroundColor: colors.surface, borderRadius: radius.md, gap: 2 }]}>
      <Text variant="bodyStrong" color={color}>{title}</Text>
      {body ? <Text muted>{body}</Text> : null}
    </View>
  );
}

export function Items({ order }: { order: Order }) {
  const { t } = useTranslation();
  const { colors, space, radius } = useTheme();
  return (
    <View style={[styles.box, { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius.md, gap: space.xs }]}>
      {order.items.map((item, i) => (
        <View key={`${item.optionId ?? i}`} style={styles.line}>
          <View style={[styles.thumb, { backgroundColor: colors.surfaceMuted }]}>
            {item.cover?.thumbUrl ? (
              <Image source={{ uri: item.cover.thumbUrl }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
            ) : <Icon name="image" size={16} color={colors.textMuted} />}
          </View>
          <View style={styles.fill}>
            <Text numberOfLines={2}>{item.name}</Text>
            <Text variant="caption" muted>{[item.optionLabel, `× ${item.quantity}`].filter(Boolean).join(' · ')}</Text>
          </View>
          <Text>{formatTzs(item.priceTzs * item.quantity)}</Text>
        </View>
      ))}
      <View style={[styles.totals, { borderTopColor: colors.border }]}>
        <Row label={t('cart.items')} value={formatTzs(order.itemsTzs)} />
        <Row label={order.fulfilment === 'PICKUP' ? t('checkout.pickup') : t('cart.delivery')}
          value={order.deliveryTzs > 0 ? formatTzs(order.deliveryTzs) : t('cart.free')} />
        <Row label={t('cart.total')} value={formatTzs(order.totalTzs)} strong />
      </View>
    </View>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.line}>
      <Text variant={strong ? 'bodyStrong' : 'body'} style={styles.fill}>{label}</Text>
      <Text variant={strong ? 'bodyStrong' : 'body'}>{value}</Text>
    </View>
  );
}

/** A shop, buyer or agent: photo, name and role; Message, and Call when a phone is shown. */
export function Person({ role, name, username, avatarUrl, userId, phone, testID }: {
  role: string;
  name: string;
  username?: string | null;
  avatarUrl?: string | null;
  userId?: string | null;
  phone?: string | null;
  testID?: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, radius } = useTheme();
  return (
    <View style={[styles.person, { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius.lg }]} testID={testID}>
      <Avatar uri={avatarUrl ?? null} name={username || name} size={40} />
      <View style={styles.fill}>
        <Text variant="caption" muted>{role}</Text>
        <Text variant="bodyStrong" numberOfLines={1}>{name}</Text>
        {phone ? <Text variant="caption" muted>{localPhone(phone)}</Text> : null}
      </View>
      {phone ? (
        <Pressable onPress={() => void Linking.openURL(`tel:${phone}`).catch(() => undefined)} accessibilityRole="button"
          accessibilityLabel={t('orders.call', { name })} hitSlop={6} style={styles.iconButton} testID={testID ? `${testID}-call` : undefined}>
          <Icon name="phone" size={20} color={colors.primary} />
        </Pressable>
      ) : null}
      {userId ? (
        <Button kind="soft" label={t('chat.message')} style={styles.message}
          onPress={() => router.push({ pathname: '/chat/[userId]', params: { userId } })} />
      ) : null}
    </View>
  );
}

/** The phone's maps app at the delivery pin, else searching for the address. */
export function mapsUrl(address: NonNullable<Order['address']>): string {
  const query = [address.text, address.landmark, address.region].filter(Boolean).join(', ');
  if (address.lat != null && address.lng != null) {
    return Platform.OS === 'ios'
      ? `http://maps.apple.com/?ll=${address.lat},${address.lng}&q=${encodeURIComponent(query)}`
      : `geo:${address.lat},${address.lng}?q=${address.lat},${address.lng}`;
  }
  return Platform.OS === 'ios' ? `http://maps.apple.com/?q=${encodeURIComponent(query)}` : `geo:0,0?q=${encodeURIComponent(query)}`;
}

export function Address({ order }: { order: Order }) {
  const { t } = useTranslation();
  const { colors, space, radius } = useTheme();
  if (order.fulfilment === 'PICKUP') {
    return <Notice title={t('orders.pickupTitle')} body={t('orders.pickupBody')} />;
  }
  if (!order.address) return null;
  const address = order.address;
  return (
    <View style={[styles.box, { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius.md, gap: space.xs }]}
      testID="order-address">
      <View style={styles.line}>
        <Icon name="pin" size={20} color={colors.textMuted} />
        <View style={styles.fill}>
          <Text variant="caption" muted>{t('checkout.deliverTo')}</Text>
          <Text selectable>{address.text}</Text>
          {address.landmark ? <Text variant="caption" muted>{t('orders.landmark', { landmark: address.landmark })}</Text> : null}
          {address.region ? <Text variant="caption" muted>{address.region}</Text> : null}
        </View>
      </View>
      <Button kind="secondary" label={t('orders.openInMaps')} testID="order-maps"
        onPress={() => void Linking.openURL(mapsUrl(address)).catch(() => undefined)} />
      {order.note ? <Text variant="caption" muted>{t('orders.noteFromBuyer', { note: order.note })}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  box: { borderWidth: 1, padding: 14 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  thumb: { width: 40, height: 40, borderRadius: radii.sm, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  totals: { gap: 4, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, padding: 10 },
  iconButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  message: { paddingHorizontal: 14 },
});
