// A caption with its hashtags tappable (BR-FD-10/11). Used by the feed card, the post detail and
// the pinned caption above a post's comments, so a tag behaves the same everywhere. Over a video
// (`onMedia`, The Ocean) it is white, tags in bold white: purple does not read on a dark frame. On a
// coloured surface (your own comment's purple bubble) `ink` does the same without the shadow.
import { useRouter } from 'expo-router';
import { StyleSheet } from 'react-native';
import { captionParts } from '@/posting/hashtags';
import { useTheme } from '@/theme/ThemeProvider';
import { overlay } from '@/theme/tokens';
import { Text } from './Text';

export function Caption({ caption, username, onUsernamePress, numberOfLines, onPress, onMedia = false, ink: inkOn }: {
  caption: string;
  /** Shown in bold before the caption, as the designs have it. */
  username?: string;
  onUsernamePress?: () => void;
  numberOfLines?: number;
  onPress?: () => void;
  onMedia?: boolean;
  /** Text colour on a coloured surface; tags turn bold in it. */
  ink?: string;
}) {
  const router = useRouter();
  const { colors } = useTheme();
  const openTag = (tag: string) => router.push({ pathname: '/t/[tag]', params: { tag } });
  // Each span sets its own colour (Text defaults to the theme's), so the white has to reach them all.
  const ink = onMedia ? overlay.onScrim : inkOn;

  return (
    <Text numberOfLines={numberOfLines} onPress={onPress} color={ink} style={onMedia ? styles.onMedia : undefined}>
      {username ? <Text variant="bodyStrong" color={ink} onPress={onUsernamePress}>{username} </Text> : null}
      {captionParts(caption).map((part, index) => (part.tag
        ? (
          <Text key={`${index}-${part.text}`} color={ink ?? colors.brand}
            variant={ink ? 'bodyStrong' : undefined} accessibilityRole="link"
            onPress={() => openTag(part.tag!)}>
            {part.text}
          </Text>
        )
        : <Text key={`${index}-plain`} color={ink}>{part.text}</Text>))}
    </Text>
  );
}

const styles = StyleSheet.create({
  onMedia: { textShadowColor: 'rgba(0, 0, 0, 0.5)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
});
