// Comments as a sheet over the video (App Flow §16.4 step 5, Kidili K2.3b): the Ocean opens the
// post's comments without leaving it, so the video keeps playing above the sheet.
//
// It is an overlay in the root layout, not a Modal: the comment menu, Report and Delete open in the
// one bottom sheet (src/components/Sheet.tsx) on top of it, and iOS cannot stack a modal on a
// modal. Being outside that sheet also means it keeps the draft and any unsent comment while a
// menu is open. Back, the backdrop and ✕ close it; so does any screen opened from it (a #tag in a
// comment), which would otherwise appear under it.
import { usePathname } from 'expo-router';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';
import { useTheme } from '@/theme/ThemeProvider';
import { touchTarget } from '@/theme/tokens';
import { CommentsPanel } from './CommentsPanel';
import { Icon } from './Icon';
import { useAndroidKeyboardHeight } from './keyboard';
import { Text } from './Text';

const useCommentsSheet = create<{ postId: string | null }>(() => ({ postId: null }));

export function openComments(postId: string): void {
  useCommentsSheet.setState({ postId });
}

export function closeComments(): void {
  useCommentsSheet.setState({ postId: null });
}

export function CommentsSheetHost() {
  const postId = useCommentsSheet((s) => s.postId);
  const { t } = useTranslation();
  const { colors, radius, space } = useTheme();
  const insets = useSafeAreaInsets();
  const keyboard = useAndroidKeyboardHeight();
  const pathname = usePathname();
  const shownAt = useRef(pathname);

  useEffect(() => {
    if (shownAt.current === pathname) return;
    shownAt.current = pathname;
    closeComments();
  }, [pathname]);

  useEffect(() => {
    if (!postId) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      closeComments();
      return true;
    });
    return () => sub.remove();
  }, [postId]);

  if (!postId) return null;
  return (
    <KeyboardAvoidingView style={[StyleSheet.absoluteFill, { paddingTop: insets.top, paddingBottom: keyboard }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Pressable style={[styles.fill, styles.backdrop]} onPress={closeComments} importantForAccessibility="no" />
      {/* 70% of the screen, less when the keyboard needs the room. The bottom inset stays while
          typing: the height Android reports leaves out the navigation bar, so without it the input
          sat behind the keyboard by that much (found on UAT 2026-11-03). */}
      <View testID="comments-sheet" accessibilityViewIsModal style={[styles.sheet, {
        backgroundColor: colors.bg, borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md,
        paddingBottom: insets.bottom + space.xs,
      }]}>
        <View style={[styles.grabber, { backgroundColor: colors.border }]} />
        <View style={[styles.header, { paddingHorizontal: space.md, borderBottomColor: colors.border }]}>
          <Text variant="bodyStrong" accessibilityRole="header">{t('comments.title')}</Text>
          <Pressable onPress={closeComments} accessibilityRole="button" accessibilityLabel={t('common.close')}
            hitSlop={8} style={styles.close}>
            <Icon name="close" color={colors.text} />
          </Pressable>
        </View>
        <CommentsPanel postId={postId} />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    height: '70%', flexShrink: 1,
    shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: -2 }, elevation: 12,
  },
  grabber: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginTop: 8 },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    minHeight: touchTarget, borderBottomWidth: StyleSheet.hairlineWidth,
  },
  close: { position: 'absolute', right: 8, minWidth: touchTarget, minHeight: touchTarget, alignItems: 'center', justifyContent: 'center' },
});
