// Bottom bar (App Flow §16.1, BR-BN-02) as Baraza's floating dock (Design Brief §16.4): Home ·
// Udaku · + · Chat · Profile in a raised capsule clear of the screen's edges. Every tab is its icon
// over its name (BR-BN-02, "with labels"); the open one has a lilac pill behind the icon and is
// purple, the others a muted grey. The + is not a tab: a terracotta speech bubble that opens the Create menu (§16.5). Tapping the
// active tab again scrolls it to the top (useScrollToTop), and Home on Home returns to Posts.
// While Home shows The Ocean the dock is ink on the Ocean's black, so the video is not cut off by a
// cream strip: white for the active tab, a warm grey for the rest.
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type Tabs from 'expo-router/js-tabs';
import { useTranslation } from 'react-i18next';
import { useHomeSection } from '@/stores/home';
import { useTheme } from '@/theme/ThemeProvider';
import { bubble, maxFontScale, overlay, squircle, touchTarget } from '@/theme/tokens';
import { useChatCounts } from '@/api/chat';
import { useUdakuCounts } from '@/api/rooms';
import { openCreateMenu } from './CreateMenu';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const TABS: Record<string, { icon: IconName | 'avatar'; label: string }> = {
  index: { icon: 'home', label: 'tabs.home' },
  udaku: { icon: 'udaku', label: 'tabs.udaku' },
  chat: { icon: 'comment', label: 'tabs.chat' },
  profile: { icon: 'avatar', label: 'tabs.profile' },
};

/** The + sits after this many tabs. */
const CREATE_AFTER = 2;

export function TabBar({ state, navigation, insets }: TabBarProps) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const ocean = useHomeSection((s) => s.section === 'ocean') && state.routes[state.index]?.name === 'index';
  const counts = useChatCounts().data;
  const chatDot = (counts?.unreadChats ?? 0) + (counts?.requests ?? 0) > 0;
  const udakuDot = (useUdakuCounts().data?.unreadRooms ?? 0) > 0;

  const tabs = state.routes.map((route, index) => {
    const tab = TABS[route.name];
    if (!tab) return null;
    const focused = state.index === index;
    const color = ocean ? (focused ? overlay.onScrim : overlay.onOceanMuted) : focused ? colors.brand : colors.textMuted;
    const label = route.name === 'chat' && chatDot ? t('chat.tabUnread') : route.name === 'udaku' && udakuDot ? t('rooms.tabUnread') : t(tab.label);
    const onPress = () => {
      const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
      if (!focused && !event.defaultPrevented) navigation.navigate(route.name);
      // Home while Home is open: back to Posts from The Ocean, Stories or Shops (Posts itself
      // scrolls to the top on the same press).
      if (focused && route.name === 'index') useHomeSection.getState().setSection('posts');
    };
    return (
      <Pressable key={route.key} onPress={onPress} accessibilityRole="tab" accessibilityLabel={label}
        accessibilityState={{ selected: focused }} testID={`tab-${route.name}`}
        style={styles.tab}>
        <View style={[styles.pill, focused && { backgroundColor: ocean ? overlay.dockOnOcean : colors.brandSoft }]}>
          {tab.icon === 'avatar' ? (
            // The ring carries this tab the way the stroke carries the others, so it uses the same
            // `color`: never transparent, which left an invisible tile (3.12.c, WCAG 3:1 for controls).
            <View style={[styles.avatar, { borderColor: color }]}>
              <View style={[styles.avatarInner, { backgroundColor: focused ? colors.brand : colors.surfaceMuted }]} />
            </View>
          ) : (
            <Icon name={tab.icon} color={color} filled={focused} fillColor={color} />
          )}
          {route.name === 'chat' && chatDot ? <View testID="chat-dot" style={[styles.dot, { backgroundColor: colors.primary, borderColor: colors.surface }]} /> : null}
          {route.name === 'udaku' && udakuDot ? <View testID="udaku-dot" style={[styles.dot, { backgroundColor: colors.accent, borderColor: colors.surface }]} /> : null}
        </View>
        {/* Long names (Nyumbani) shrink to fit rather than wrap or clip. */}
        <Text variant="chip" color={color} style={styles.label} maxFontSizeMultiplier={maxFontScale.compact}
          numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{t(tab.label)}</Text>
      </Pressable>
    );
  });

  tabs.splice(CREATE_AFTER, 0, (
    <Pressable key="create" onPress={openCreateMenu} accessibilityRole="button" accessibilityLabel={t('tabs.create')}
      style={styles.create} testID="tab-create">
      <View style={[styles.plus, bubble(52), { backgroundColor: colors.primary, shadowColor: colors.primary }]}>
        <Icon name="plus" size={26} color={colors.onPrimary} strokeWidth={2.5} />
      </View>
    </Pressable>
  ));

  return (
    <View testID="tab-bar" style={[styles.ground, {
      backgroundColor: ocean ? overlay.ocean : colors.bg,
      paddingBottom: Math.max(insets.bottom, 12),
    }]}>
      <View style={[styles.dock, {
        backgroundColor: ocean ? overlay.dockOcean : colors.surface,
        borderColor: ocean ? overlay.dockOcean : colors.border,
      }]}>
        {tabs}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ground: { paddingHorizontal: 16, paddingTop: 6 },
  dock: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', height: 64, borderRadius: 32,
    borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 6,
    shadowColor: '#1E1A16', shadowOpacity: 0.14, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 8,
  },
  tab: { flex: 1, minWidth: touchTarget, height: 60, alignItems: 'center', justifyContent: 'center', gap: 2 },
  pill: { width: 52, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 12, lineHeight: 15 },
  create: { minWidth: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  plus: {
    alignItems: 'center', justifyContent: 'center',
    shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.35, shadowRadius: 12, elevation: 4,
  },
  dot: { position: 'absolute', top: 0, right: 10, width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
  avatar: { width: 26, height: 26, borderRadius: squircle(26), borderWidth: 2, padding: 1.5 },
  avatarInner: { flex: 1, borderRadius: squircle(20) },
});
