// The ring round an avatar that has a story (BR-ST-04; Baraza squircle): purple while there is one
// you have not seen, a grey line once you have seen them all, a spinning-looking dashed one while
// yours is still being processed (App Flow §16.3 step 7). No ring, no extra space.
import { StyleSheet, View } from 'react-native';
import type { Ring } from '@/api/stories';
import { useTheme } from '@/theme/ThemeProvider';
import { squircle } from '@/theme/tokens';
import { Avatar } from './Avatar';

const GAP = 2;
const LINE = 2.5;

export function StoryAvatar({ uri, name, size, ring, processing = false }: {
  uri?: string | null; name: string; size: number; ring: Ring; processing?: boolean;
}) {
  const { colors } = useTheme();
  if (!ring && !processing) return <Avatar uri={uri} name={name} size={size} />;
  const outer = size + 2 * (GAP + LINE);
  return (
    <View testID={`story-ring-${processing ? 'processing' : ring}`}
      style={[styles.ring, {
        width: outer, height: outer, borderRadius: squircle(outer), borderWidth: LINE,
        borderColor: processing ? colors.textMuted : ring === 'unseen' ? colors.brand : colors.border,
        borderStyle: processing ? 'dashed' : 'solid',
      }]}>
      <Avatar uri={uri} name={name} size={size} />
    </View>
  );
}

const styles = StyleSheet.create({ ring: { alignItems: 'center', justifyContent: 'center' } });
