// New story (App Flow §16.3 step 2; BR-ST-01), from Story in the Create menu or "Add to your
// story": a photo or a video of at most 60 s, from the library or the camera, then a line of text
// on it (optional, 200 characters), then *Share to story*. The preview is the story as it will be
// seen, full height on black, with the text in a dark band. Sharing runs in the background
// (src/stories/post.ts): the screen closes at once and the Stories tab follows it.
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Button } from '@/components/Button';
import { Header } from '@/components/Header';
import { Icon, type IconName } from '@/components/Icon';
import { useAndroidKeyboardHeight } from '@/components/keyboard';
import { formatDuration } from '@/components/PostMedia';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { type PhotoSource, pickImage, pickVideo } from '@/media/pickImage';
import { useHomeSection } from '@/stores/home';
import { MAX_STORY_TEXT, runStoryPosting, useStoryPosting } from '@/stories/post';
import { useTheme } from '@/theme/ThemeProvider';
import { overlay, radius as radii } from '@/theme/tokens';

interface Picked { kind: 'IMAGE' | 'VIDEO'; uri: string; width: number; height: number; mimeType?: string; durationMs?: number }

export default function NewStory() {
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, space } = useTheme();
  const keyboard = useAndroidKeyboardHeight();
  const [picked, setPicked] = useState<Picked | null>(null);
  const [text, setText] = useState('');
  const sending = useStoryPosting((s) => s.draft?.phase === 'sending');

  const choose = async (kind: 'IMAGE' | 'VIDEO', source: PhotoSource) => {
    if (kind === 'VIDEO') {
      const video = await pickVideo(source, t);
      if (video) setPicked({ kind, uri: video.uri, width: video.width, height: video.height, mimeType: video.mimeType, durationMs: video.durationMs });
    } else {
      const photo = await pickImage(source, t);
      if (photo) setPicked({ kind, ...photo });
    }
  };

  const share = () => {
    if (!picked) return;
    useStoryPosting.getState().start({ kind: picked.kind, uri: picked.uri, width: picked.width, height: picked.height, mimeType: picked.mimeType, text });
    void runStoryPosting(queryClient);
    useHomeSection.getState().setSection('stories');
    router.back();
  };

  const source = (icon: IconName, label: string, onPress: () => void) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => [styles.source, { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.8 : 1 }]}>
      <Icon name={icon} size={26} color={colors.brand} />
      <Text variant="bodyStrong">{label}</Text>
    </Pressable>
  );

  return (
    <Screen padded={false} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={[styles.fill, { paddingBottom: keyboard }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ paddingHorizontal: space.md }}>
          <Header title={t('stories.new')} />
        </View>
        {picked ? (
          <View style={[styles.fill, { paddingHorizontal: space.md, gap: space.sm }]}>
            <View testID="story-preview" style={[styles.preview, { borderRadius: radii.media }]}>
              {picked.kind === 'VIDEO' ? <VideoPreview uri={picked.uri} /> : (
                <Image source={{ uri: picked.uri }} style={StyleSheet.absoluteFill} contentFit="contain" accessibilityIgnoresInvertColors
                  accessibilityLabel={t('stories.preview')} />
              )}
              {picked.kind === 'VIDEO' && picked.durationMs ? (
                <View style={[styles.badge, { backgroundColor: overlay.scrim }]}>
                  <Icon name="video" size={14} color={overlay.onScrim} />
                  <Text variant="caption" color={overlay.onScrim}>{formatDuration(picked.durationMs)}</Text>
                </View>
              ) : null}
              {text.trim() ? (
                <View style={[styles.band, { backgroundColor: overlay.scrim }]}>
                  <Text variant="bodyStrong" color={overlay.onScrim} style={styles.center}>{text.trim()}</Text>
                </View>
              ) : null}
              <Pressable onPress={() => setPicked(null)} accessibilityRole="button" accessibilityLabel={t('stories.change')}
                style={[styles.change, { backgroundColor: overlay.glass }]}>
                <Icon name="close" size={18} color={overlay.onScrim} />
              </Pressable>
            </View>
            <TextInput value={text} onChangeText={setText} maxLength={MAX_STORY_TEXT} placeholder={t('stories.textPlaceholder')}
              placeholderTextColor={colors.textMuted} accessibilityLabel={t('stories.textPlaceholder')}
              style={[styles.input, { color: colors.text, backgroundColor: colors.surface, borderColor: colors.border }]} />
            <Button label={t('stories.share')} onPress={share} disabled={sending} />
          </View>
        ) : (
          <View style={[styles.fill, { padding: space.md, gap: space.sm }]}>
            <Text muted>{t('stories.pickBody')}</Text>
            <View style={styles.grid}>
              {source('image', t('stories.photo'), () => void choose('IMAGE', 'library'))}
              {source('camera', t('stories.takePhoto'), () => void choose('IMAGE', 'camera'))}
            </View>
            <View style={styles.grid}>
              {source('video', t('stories.video'), () => void choose('VIDEO', 'library'))}
              {source('play', t('stories.recordVideo'), () => void choose('VIDEO', 'camera'))}
            </View>
          </View>
        )}
      </KeyboardAvoidingView>
    </Screen>
  );
}

/** The picked video, muted and looping, as it will play in the viewer. */
function VideoPreview({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = true;
    instance.muted = true;
    instance.play();
  });
  return <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} />;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grid: { flexDirection: 'row', gap: 10 },
  source: { flex: 1, minHeight: 110, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  preview: { flex: 1, backgroundColor: '#000', overflow: 'hidden' },
  band: { position: 'absolute', left: 0, right: 0, bottom: '18%', paddingHorizontal: 16, paddingVertical: 10 },
  center: { textAlign: 'center' },
  badge: { position: 'absolute', left: 12, top: 12, flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 4 },
  change: { position: 'absolute', right: 10, top: 10, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 46, borderRadius: 23, borderWidth: 1, paddingHorizontal: 16, fontSize: 15 },
});
