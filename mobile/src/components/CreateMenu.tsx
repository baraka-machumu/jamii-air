// The Create menu behind the dock's + (App Flow §16.5, BR-BN-02) as Baraza's tiles (Design Brief
// §16.9): "Share something", then Post (terracotta) and Ocean video (deep water) as the two big
// tiles, Story and Udaku update below them, Sell a product as a wide row. Each item switches on in
// its stage (Plan K1.3 → K2–K6); until then its tile is faded, says "Coming soon" and does nothing.
// Ocean video (K2) is New post for a video only: every video post is in The Ocean (ADR-016). Story
// (K3) opens New story. Sell a product opens Apply to sell (K6a), which sends an approved seller
// straight on to New product (K6b).
import { type Href, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { maxFontScale, overlay, radius, squircle, touchTarget } from '@/theme/tokens';
import { Icon, type IconName } from './Icon';
import { closeSheet, openSheet } from './Sheet';
import { Text } from './Text';

type Key = 'post' | 'story' | 'ocean' | 'udaku' | 'sell';

/** Where each item goes; none while its stage is not built. */
const HREF: Partial<Record<Key, Href>> = {
  post: '/create',
  story: '/story/new',
  ocean: { pathname: '/create', params: { kind: 'video' } },
  udaku: '/room/pick',
  sell: { pathname: '/sell', params: { next: 'product' } },
};

export function openCreateMenu(): void {
  openSheet(<CreateMenu />);
}

function CreateMenu() {
  const { t } = useTranslation();
  const { colors, space } = useTheme();
  return (
    <View accessibilityViewIsModal style={{ paddingBottom: space.xs, gap: 10 }}>
      <View style={styles.top}>
        <Text variant="heading" accessibilityRole="header">{t('createMenu.title')}</Text>
        <Pressable onPress={closeSheet} accessibilityRole="button" accessibilityLabel={t('common.close')}
          style={[styles.close, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Icon name="close" size={18} color={colors.text} />
        </Pressable>
      </View>
      <View style={styles.grid}>
        <Tile k="post" icon="image" big bg={colors.primary} fg={colors.onPrimary} iconBg="rgba(255,255,255,0.2)" />
        <Tile k="ocean" icon="ocean" big bg={overlay.oceanTile} fg={overlay.onScrim} iconBg={overlay.glass} />
      </View>
      <View style={styles.grid}>
        <Tile k="story" icon="story" bg={colors.brandSoft} fg={colors.text} iconColor={colors.brand} />
        <Tile k="udaku" icon="udaku" bg={colors.accentSoft} fg={colors.text} iconColor={colors.accent} />
      </View>
      <Tile k="sell" icon="tag" wide bg={colors.surface} fg={colors.text} iconColor={colors.primary} border={colors.border} />
    </View>
  );
}

function Tile({ k, icon, bg, fg, iconColor, iconBg, border, big = false, wide = false }: {
  k: Key; icon: IconName; bg: string; fg: string; iconColor?: string; iconBg?: string; border?: string; big?: boolean; wide?: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const href = HREF[k];
  const label = t(`createMenu.${k}`);
  const body = href ? t(`createMenu.${k}Body`) : t('createMenu.soon');
  const glyph = (
    <View style={[styles.glyph, iconBg ? { backgroundColor: iconBg } : null]}>
      <Icon name={icon} size={22} color={iconColor ?? fg} />
    </View>
  );
  return (
    <Pressable
      disabled={!href}
      onPress={() => { if (!href) return; closeSheet(); router.push(href); }}
      accessibilityRole="button" accessibilityLabel={`${label}, ${body}`} accessibilityState={{ disabled: !href }}
      testID={`create-${k}`}
      style={({ pressed }) => [
        wide ? styles.wide : [styles.tile, { height: big ? 150 : 120 }],
        { backgroundColor: bg, borderColor: border ?? bg, opacity: pressed ? 0.8 : href ? 1 : 0.72 },
      ]}>
      {glyph}
      <View style={wide ? styles.flex : null}>
        <Text variant={big ? 'title' : 'bodyStrong'} color={fg} maxFontSizeMultiplier={maxFontScale.compact} numberOfLines={1}>{label}</Text>
        <Text variant="caption" color={fg} maxFontSizeMultiplier={maxFontScale.compact} numberOfLines={2} style={styles.body}>{body}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 4 },
  close: { width: touchTarget, height: touchTarget, borderRadius: squircle(touchTarget), borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', gap: 10 },
  tile: { flex: 1, borderRadius: radius.card, borderWidth: 1, padding: 16, justifyContent: 'space-between' },
  wide: { minHeight: 64, borderRadius: 20, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12 },
  glyph: { width: 44, height: 44, borderRadius: squircle(44), alignItems: 'center', justifyContent: 'center' },
  body: { marginTop: 1 },
});
