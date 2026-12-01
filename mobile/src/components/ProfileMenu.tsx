// The menu behind ☰ on My profile (App Flow §16.10): Saved, My orders (K6 P3.4), Payments, Start selling — or
// My shop once Kidili approved you (K6a) — Deliveries for anyone a shop has added as a delivery
// agent, or invited to be one (P3.6), and Settings.
import { type Href, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAgentShops } from '@/api/deliveries';
import { useMySeller } from '@/api/sellers';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { touchTarget } from '@/theme/tokens';
import { Icon, type IconName } from './Icon';
import { closeSheet, openSheet } from './Sheet';
import { Text } from './Text';

export function openProfileMenu(): void {
  openSheet(<ProfileMenu />);
}

function ProfileMenu() {
  const { t } = useTranslation();
  const { colors, space } = useTheme();
  const seller = useMySeller().data;
  const pending = seller?.application?.status === 'PENDING';
  const agentShops = useAgentShops().data ?? [];
  const invited = agentShops.filter((s) => s.status === 'INVITED').length;
  const delivering = agentShops.some((s) => s.status === 'ACTIVE');
  return (
    <View accessibilityViewIsModal style={{ paddingBottom: space.xs }}>
      <Row icon="bookmark" label={t('saved.title')} body={t('saved.menuBody')} href="/saved" testID="menu-saved" />
      <Row icon="box" label={t('orders.mine')} body={t('orders.menuBody')} href="/orders" testID="menu-orders" />
      <Row icon="receipt" label={t('payments.title')} body={t('payments.menuBody')} href={'/payments' as Href} testID="menu-payments" />
      {seller?.shop ? (
        <Row icon="bag" label={t('sellers.myShop')} body={seller.shop.shopName} href="/my-shop" testID="menu-shop" />
      ) : (
        <Row icon="bag" label={t('sellers.startSelling')} body={pending ? t('sellers.menuPending') : t('sellers.menuBody')} href="/sell" testID="menu-sell" />
      )}
      {delivering || invited ? (
        <Row icon="truck" label={t('deliveries.title')} testID="menu-deliveries" href="/deliveries"
          body={invited ? t('deliveries.menuInvites', { count: invited }) : t('deliveries.menuBody')} />
      ) : null}
      <Row icon="settings" label={t('settings.title')} href="/settings" testID="menu-settings" />
      <Pressable onPress={closeSheet} accessibilityRole="button" accessibilityLabel={t('common.cancel')}
        style={({ pressed }) => [styles.cancel, { borderColor: colors.border, marginTop: space.sm, opacity: pressed ? 0.7 : 1 }]}>
        <Text variant="button">{t('common.cancel')}</Text>
      </Pressable>
    </View>
  );
}

function Row({ icon, label, body, href, testID }: { icon: IconName; label: string; body?: string; href: Href; testID: string }) {
  const { colors, radius } = useTheme();
  const router = useRouter();
  return (
    <Pressable onPress={() => { closeSheet(); router.push(href); }} accessibilityRole="button" accessibilityLabel={label}
      accessibilityHint={body} testID={testID} style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}>
      <View style={[styles.tile, { backgroundColor: colors.brandSoft, borderRadius: radius.md }]}>
        <Icon name={icon} color={colors.brand} />
      </View>
      <View style={styles.text}>
        <Text variant="bodyStrong">{label}</Text>
        {body ? <Text variant="caption" muted>{body}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingVertical: 6 },
  tile: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  cancel: { minHeight: touchTarget + 6, borderRadius: 999, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
