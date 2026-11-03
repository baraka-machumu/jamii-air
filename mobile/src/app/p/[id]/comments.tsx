// Comments (App Flow §7.2) as a screen: from a post, the feed and Activity. The list, the input
// and the long-press menu are the panel's (src/components/CommentsPanel.tsx), which the Ocean also
// opens as a sheet over the video (§16.4).
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { CommentsPanel } from '@/components/CommentsPanel';
import { Header } from '@/components/Header';
import { useAndroidKeyboardHeight } from '@/components/keyboard';
import { Screen } from '@/components/Screen';
import { useTheme } from '@/theme/ThemeProvider';

export default function Comments() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const { space } = useTheme();
  const keyboard = useAndroidKeyboardHeight();

  return (
    <Screen padded={false} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={[styles.fill, { paddingBottom: keyboard }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ paddingHorizontal: space.md }}><Header title={t('comments.title')} /></View>
        <CommentsPanel postId={id} />
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
